import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/accident_sensor.dart';
import '../../core/api_client.dart';
import '../../core/app_state.dart';
import '../../core/location_service.dart';
import '../../core/taungoo_data.dart';
import '../../widgets/clean_ui.dart';
import '../../widgets/gotaungoo_logo.dart';
import '../../widgets/taungoo_osm_map.dart';

class CustomerShell extends StatefulWidget {
  final AppState state;
  const CustomerShell({super.key, required this.state});

  @override
  State<CustomerShell> createState() => _CustomerShellState();
}

class _CustomerShellState extends State<CustomerShell> {
  int _tabIndex = 0; // 0=Book, 1=Order, 2=OfflineCall, 3=History, 4=Settings/Profile

  List<dynamic> _vehicleTypes = [];
  int? _selectedVtId;
  int _passengerCount = 1;
  String _bookingMode = 'smart';
  String _scheduleMode = 'now';
  DateTime _scheduledDateTime = DateTime.now().add(const Duration(hours: 1));
  final _notesCtrl = TextEditingController();

  String _pinMode = 'pickup';
  String _pickupName = taungooLandmarks[0].name;
  double _pickupLat = taungooLandmarks[0].lat;
  double _pickupLng = taungooLandmarks[0].lng;

  String _destName = taungooLandmarks[3].name;
  double _destLat = taungooLandmarks[3].lat;
  double _destLng = taungooLandmarks[3].lng;

  List<dynamic> _availableDrivers = [];
  List<dynamic> _favorites = [];
  int? _selectedDriverId;
  Map<String, dynamic>? _fareEstimate;
  List<dynamic> _bookings = [];

  bool _loading = true;
  bool _locatingGps = false;
  bool _submitting = false;
  bool _accidentDialogOpen = false;
  StreamSubscription<AccidentEvent>? _sensorSub;
  String _offlineCatFilter = 'all';
  String _offlineSearch = '';

  @override
  void initState() {
    super.initState();
    widget.state.addListener(_onStateChanged);
    _loadAll();
    _detectMyGps(silent: true);
    _sensorSub = AccidentSensorService.stream.listen(_onAccidentDetected);
  }

  @override
  void dispose() {
    _sensorSub?.cancel();
    widget.state.removeListener(_onStateChanged);
    _notesCtrl.dispose();
    super.dispose();
  }

  void _onAccidentDetected(AccidentEvent ev) {
    if (!mounted || _accidentDialogOpen) return;
    final active = _bookings.firstWhere(
      (b) => ['accepted', 'driver_arrived', 'in_progress'].contains(b['status']),
      orElse: () => null,
    );
    if (active == null) return;
    _accidentDialogOpen = true;
    showAccidentCountdownDialog(
      context: context,
      gForce: ev.gForce,
      tiltDeg: ev.tiltDeg,
      onSendSos: () => _sendSafetyAlert(
        active['id'] as int,
        alertType: 'accident_sensor',
        gForce: ev.gForce,
        tiltDeg: ev.tiltDeg,
      ),
    ).whenComplete(() => _accidentDialogOpen = false);
  }

  Future<void> _sendSafetyAlert(
    int bookingId, {
    String alertType = 'manual_sos',
    double? gForce,
    double? tiltDeg,
  }) async {
    try {
      final pos = await LocationService.getCurrentLocation();
      await widget.state.api.post(
        '/safety/alerts',
        body: {
          'booking_id': bookingId,
          'alert_type': alertType,
          'severity': 'critical',
          'latitude': pos?.lat ?? _pickupLat,
          'longitude': pos?.lng ?? _pickupLng,
          'g_force': gForce,
          'tilt_deg': tiltDeg,
        },
      );
      _toast('🚨 Emergency Alert sent to GoTaungoo Admin & Family!');
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  void _onStateChanged() {
    if (!mounted) return;
    if (widget.state.wsToastMessage != null) {
      final msg = widget.state.wsToastMessage!;
      widget.state.clearWsToast();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg), backgroundColor: kPrimaryBlue),
      );
      _refreshBookings();
    }
    setState(() {});
  }

  Future<void> _detectMyGps({bool silent = false}) async {
    setState(() => _locatingGps = true);
    final pos = await LocationService.getCurrentLocation();
    if (!mounted) return;
    setState(() => _locatingGps = false);
    if (pos == null) {
      if (!silent) _toast('Please allow Location access and turn on GPS.', isError: true);
      return;
    }
    setState(() {
      _pickupLat = pos.lat;
      _pickupLng = pos.lng;
      _pickupName = 'My GPS (${pos.lat}, ${pos.lng})';
    });
    _loadDriversAndFare();
    final place = await reverseGeocode(pos.lat, pos.lng, 'My Location');
    if (mounted && _pickupLat == pos.lat && _pickupLng == pos.lng) {
      setState(() => _pickupName = place);
    }
    if (!silent) _toast('GPS updated: $place');
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      final vt = await widget.state.api.get('/customer/vehicle-types') as List;
      final bk = await widget.state.api.get('/bookings/my') as List;
      List fav = [];
      try {
        fav = await widget.state.api.get('/customer/favorites') as List;
      } catch (_) {}

      if (mounted) {
        setState(() {
          _vehicleTypes = vt;
          _bookings = bk;
          _favorites = fav;
          if (_selectedVtId == null && vt.isNotEmpty) {
            _selectedVtId = vt.first['id'] as int;
          }
        });
      }
      await _loadDriversAndFare();
      await widget.state.syncOfflineDirectory();
    } on ApiException catch (e) {
      if (e.isNetworkError && mounted) {
        setState(() => _tabIndex = 2);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _refreshBookings() async {
    try {
      final bk = await widget.state.api.get('/bookings/my') as List;
      if (mounted) setState(() => _bookings = bk);
    } catch (_) {}
  }

  Future<void> _loadDriversAndFare() async {
    if (_selectedVtId == null) return;
    try {
      final drvs = await widget.state.api.get(
        '/customer/available-drivers',
        params: {
          'vehicle_type_id': _selectedVtId,
          'pickup_lat': _pickupLat,
          'pickup_lng': _pickupLng,
        },
      ) as List;
      final est = await widget.state.api.get(
        '/customer/estimate-fare',
        params: {
          'vehicle_type_id': _selectedVtId,
          'pickup_lat': _pickupLat,
          'pickup_lng': _pickupLng,
          'destination_lat': _destLat,
          'destination_lng': _destLng,
        },
      ) as Map<String, dynamic>;
      if (mounted) {
        setState(() {
          _availableDrivers = drvs;
          _fareEstimate = est;
          if (drvs.isNotEmpty && !drvs.any((d) => d['driver_id'] == _selectedDriverId)) {
            _selectedDriverId = drvs.first['driver_id'] as int;
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _onMapTap(double lat, double lng) async {
    final mode = _pinMode;
    setState(() {
      if (mode == 'pickup') {
        _pickupLat = lat;
        _pickupLng = lng;
        _pickupName = 'Taungoo (${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)})';
      } else {
        _destLat = lat;
        _destLng = lng;
        _destName = 'Taungoo (${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)})';
      }
    });
    _loadDriversAndFare();
    final resolved = await reverseGeocode(lat, lng, 'Taungoo');
    if (!mounted) return;
    setState(() {
      if (mode == 'pickup' && _pickupLat == lat && _pickupLng == lng) {
        _pickupName = resolved;
      } else if (mode == 'destination' && _destLat == lat && _destLng == lng) {
        _destName = resolved;
      }
    });
  }

  Future<void> _submitBooking() async {
    if (_pickupName.trim().toLowerCase() == _destName.trim().toLowerCase() ||
        ((_pickupLat - _destLat).abs() < 0.0004 && (_pickupLng - _destLng).abs() < 0.0004)) {
      _toast('Pickup and destination cannot be the same.', isError: true);
      return;
    }
    if (_selectedVtId == null) return;
    if (_bookingMode == 'manual' && _selectedDriverId == null) {
      _toast('Please select a driver for manual booking.', isError: true);
      return;
    }
    setState(() => _submitting = true);
    try {
      final payload = <String, dynamic>{
        'vehicle_type_id': _selectedVtId,
        'pickup_address': _pickupName,
        'pickup_lat': _pickupLat,
        'pickup_lng': _pickupLng,
        'destination_address': _destName,
        'destination_lat': _destLat,
        'destination_lng': _destLng,
        'passenger_count': _passengerCount,
        'payment_method': 'cash',
        'notes': _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
        'scheduled_at': _scheduleMode == 'schedule' ? _scheduledDateTime.toUtc().toIso8601String() : null,
      };
      if (_bookingMode == 'manual') {
        payload['driver_id'] = _selectedDriverId;
        await widget.state.api.post('/bookings/manual', body: payload);
      } else {
        await widget.state.api.post('/bookings/smart', body: payload);
      }
      _notesCtrl.clear();
      await _refreshBookings();
      _toast('Booking confirmed! Waiting for driver.');
      setState(() => _tabIndex = 1);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _confirmStatus(int id) async {
    try {
      await widget.state.api.post('/bookings/$id/confirm-status');
      await _refreshBookings();
      _toast('Trip progress confirmed!');
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _cancelBooking(int id) async {
    try {
      await widget.state.api.post('/bookings/$id/cancel');
      await _refreshBookings();
      _toast('Booking cancelled.');
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _toggleFavorite(int driverId) async {
    final isFav = _favorites.any((f) => f['driver_id'] == driverId);
    try {
      if (isFav) {
        await widget.state.api.delete('/customer/favorites/$driverId');
      } else {
        await widget.state.api.post('/customer/favorites/$driverId');
      }
      final fav = await widget.state.api.get('/customer/favorites') as List;
      if (mounted) setState(() => _favorites = fav);
    } catch (_) {}
  }

  Future<void> _callPhone(String phone) async {
    final uri = Uri(scheme: 'tel', path: phone);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri);
    } else {
      await Clipboard.setData(ClipboardData(text: phone));
      _toast('Copied phone: $phone');
    }
  }

  void _toast(String msg, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: isError ? const Color(0xFFDC2626) : kPrimaryBlue,
      ),
    );
  }

  void _pickLandmarkSheet(bool isPickup) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            isPickup ? widget.state.t('pickup') : widget.state.t('destination'),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          ...taungooLandmarks.map(
            (lm) => ListTile(
              leading: softIconTile(
                ctx,
                isPickup ? Icons.my_location : Icons.flag_rounded,
                color: isPickup ? kPrimaryBlue : const Color(0xFFE11D48),
              ),
              title: Text(lm.name, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
              onTap: () {
                setState(() {
                  if (isPickup) {
                    _pickupName = lm.name;
                    _pickupLat = lm.lat;
                    _pickupLng = lm.lng;
                  } else {
                    _destName = lm.name;
                    _destLat = lm.lat;
                    _destLng = lm.lng;
                  }
                });
                Navigator.pop(ctx);
                _loadDriversAndFare();
              },
            ),
          ),
        ],
      ),
    );
  }

  String _pageTitle(AppState s) {
    switch (_tabIndex) {
      case 0:
        return s.t('tabBook');
      case 1:
        return s.t('tabOrder');
      case 2:
        return s.t('tabOffline');
      case 3:
        return s.t('tabHistory');
      default:
        return s.lang == 'my' ? 'ဆက်တင်များ' : 'Settings';
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final openBookings = _bookings
        .where((b) => ['pending', 'accepted', 'driver_arrived', 'in_progress'].contains(b['status']))
        .toList();

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const GoTaungooLogo(size: 32, showShadow: false),
            const SizedBox(width: 10),
            Text(_pageTitle(s), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
          ],
        ),
        actions: [
          IconButton(icon: const Icon(Icons.refresh_rounded), onPressed: _loadAll),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: kPrimaryBlue))
          : IndexedStack(
              index: _tabIndex,
              children: [
                _buildBookTab(s),
                _buildOrderTab(s, openBookings),
                _buildOfflineCallTab(s),
                _buildHistoryTab(s),
                _buildSettingsTab(s),
              ],
            ),
      bottomNavigationBar: cleanBottomNav(
        context: context,
        currentIndex: _tabIndex,
        onTap: (i) => setState(() => _tabIndex = i),
        items: [
          const CleanNavItem(Icons.home_outlined),
          CleanNavItem(Icons.local_taxi_outlined, badgeCount: openBookings.length),
          const CleanNavItem(Icons.phone_outlined),
          const CleanNavItem(Icons.history_rounded),
          const CleanNavItem(Icons.settings_outlined),
        ],
      ),
    );
  }

  Widget _buildBookTab(AppState s) {
    final selectedVt = _vehicleTypes.firstWhere((v) => v['id'] == _selectedVtId, orElse: () => null);
    final maxCap = (selectedVt?['capacity'] as int?) ?? 1;
    if (_passengerCount > maxCap) _passengerCount = maxCap;

    final driverMarkers = _availableDrivers
        .where((d) => d['lat'] != null && d['lng'] != null)
        .map(
          (d) => MapMarkerData(
            lat: double.tryParse(d['lat'].toString()) ?? 18.9431,
            lng: double.tryParse(d['lng'].toString()) ?? 96.4342,
            label: d['full_name']?.toString() ?? '',
            color: const Color(0xFFF59E0B),
            icon: Icons.local_taxi_rounded,
          ),
        )
        .toList();

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 20),
        children: [
          if (s.isOffline) ...[
            cleanCard(
              context,
              child: Row(
                children: [
                  softIconTile(context, Icons.wifi_off, color: const Color(0xFFD97706)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      s.t('offlineSub'),
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                  ),
                  TextButton(
                    onPressed: () => setState(() => _tabIndex = 2),
                    child: Text(s.t('tabOffline')),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
          ],

          // Clean Taungoo Live Map
          TaungooOsmMap(
            height: 230,
            pickupLat: _pickupLat,
            pickupLng: _pickupLng,
            destLat: _destLat,
            destLng: _destLng,
            drivers: driverMarkers,
            pinModeLabel: _pinMode == 'pickup' ? 'Tap Map: ${s.t('pickup')}' : 'Tap Map: ${s.t('destination')}',
            onTapMap: _onMapTap,
          ),
          const SizedBox(height: 12),

          // Pin Mode + My GPS
          Row(
            children: [
              Expanded(
                child: ChoiceChip(
                  label: Text(s.t('pickup'), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                  selected: _pinMode == 'pickup',
                  selectedColor: softIconBg(context),
                  onSelected: (_) => setState(() => _pinMode = 'pickup'),
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: ChoiceChip(
                  label: Text(s.t('destination'), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                  selected: _pinMode == 'destination',
                  selectedColor: softIconBg(context),
                  onSelected: (_) => setState(() => _pinMode = 'destination'),
                ),
              ),
              const SizedBox(width: 6),
              FilledButton.tonalIcon(
                onPressed: _locatingGps ? null : () => _detectMyGps(),
                style: FilledButton.styleFrom(
                  backgroundColor: softIconBg(context),
                  foregroundColor: kPrimaryBlue,
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                ),
                icon: _locatingGps
                    ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.gps_fixed, size: 16),
                label: Text(s.t('detectGps'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          const SizedBox(height: 14),

          // Clean Route Card
          cleanCard(
            context,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Column(
              children: [
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: softIconTile(context, Icons.my_location),
                  title: Text(s.t('pickup'), style: TextStyle(fontSize: 11.5, color: subtleText(context))),
                  subtitle: Text(_pickupName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _pickLandmarkSheet(true),
                ),
                Divider(height: 8, color: cardBorder(context)),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: softIconTile(context, Icons.flag_rounded, color: const Color(0xFFE11D48)),
                  title: Text(s.t('destination'), style: TextStyle(fontSize: 11.5, color: subtleText(context))),
                  subtitle: Text(_destName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _pickLandmarkSheet(false),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),

          // Vehicle Cards
          Row(
            children: _vehicleTypes.map((vt) {
              final selected = vt['id'] == _selectedVtId;
              final code = vt['code']?.toString() ?? '';
              return Expanded(
                child: GestureDetector(
                  onTap: () {
                    setState(() {
                      _selectedVtId = vt['id'] as int;
                      final cap = (vt['capacity'] as int?) ?? 1;
                      if (_passengerCount > cap) _passengerCount = cap;
                    });
                    _loadDriversAndFare();
                  },
                  child: Container(
                    margin: const EdgeInsets.symmetric(horizontal: 4),
                    padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6),
                    decoration: BoxDecoration(
                      color: selected ? softIconBg(context) : cardBg(context),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: selected ? kPrimaryBlue : cardBorder(context),
                        width: selected ? 2 : 1,
                      ),
                    ),
                    child: Column(
                      children: [
                        Text(vehicleIcons[code] ?? '🚗', style: const TextStyle(fontSize: 24)),
                        const SizedBox(height: 6),
                        Text(
                          vt['name'].toString(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w800,
                            color: selected ? kPrimaryBlue : null,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${formatMMK(vt['base_fare'])} · ${vt['capacity']}p',
                          style: TextStyle(fontSize: 10, color: subtleText(context)),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 14),

          // Ride Options Card
          cleanCard(
            context,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        softIconTile(context, Icons.people_outline_rounded),
                        const SizedBox(width: 12),
                        Text('${s.t('passengers')} (Max $maxCap)', style: const TextStyle(fontWeight: FontWeight.w700)),
                      ],
                    ),
                    Row(
                      children: [
                        IconButton(
                          onPressed: _passengerCount > 1 ? () => setState(() => _passengerCount--) : null,
                          icon: const Icon(Icons.remove_circle_outline, color: kPrimaryBlue),
                        ),
                        Text('$_passengerCount', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                        IconButton(
                          onPressed: _passengerCount < maxCap ? () => setState(() => _passengerCount++) : null,
                          icon: const Icon(Icons.add_circle_outline, color: kPrimaryBlue),
                        ),
                      ],
                    ),
                  ],
                ),
                Divider(height: 20, color: cardBorder(context)),
                Row(
                  children: [
                    Expanded(
                      child: ChoiceChip(
                        label: Text(s.t('rideNow')),
                        selected: _scheduleMode == 'now',
                        selectedColor: softIconBg(context),
                        onSelected: (_) => setState(() => _scheduleMode = 'now'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ChoiceChip(
                        label: Text(s.t('scheduleRide')),
                        selected: _scheduleMode == 'schedule',
                        selectedColor: softIconBg(context),
                        onSelected: (_) async {
                          setState(() => _scheduleMode = 'schedule');
                          final pickedDate = await showDatePicker(
                            context: context,
                            firstDate: DateTime.now(),
                            lastDate: DateTime.now().add(const Duration(days: 30)),
                            initialDate: _scheduledDateTime,
                          );
                          if (pickedDate != null && mounted) {
                            final pickedTime = await showTimePicker(
                              context: context,
                              initialTime: TimeOfDay.fromDateTime(_scheduledDateTime),
                            );
                            if (pickedTime != null && mounted) {
                              setState(() {
                                _scheduledDateTime = DateTime(
                                  pickedDate.year,
                                  pickedDate.month,
                                  pickedDate.day,
                                  pickedTime.hour,
                                  pickedTime.minute,
                                );
                              });
                            }
                          }
                        },
                      ),
                    ),
                  ],
                ),
                if (_scheduleMode == 'schedule')
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      '⏰ ${formatDateTime(_scheduledDateTime.toIso8601String())}',
                      style: const TextStyle(fontSize: 12, color: kPrimaryBlue, fontWeight: FontWeight.w700),
                    ),
                  ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: ChoiceChip(
                        label: Text(s.t('smartBooking')),
                        selected: _bookingMode == 'smart',
                        selectedColor: softIconBg(context),
                        onSelected: (_) => setState(() => _bookingMode = 'smart'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ChoiceChip(
                        label: Text(s.t('manualBooking')),
                        selected: _bookingMode == 'manual',
                        selectedColor: softIconBg(context),
                        onSelected: (_) => setState(() => _bookingMode = 'manual'),
                      ),
                    ),
                  ],
                ),
                if (_bookingMode == 'manual') ...[
                  const SizedBox(height: 10),
                  if (_availableDrivers.isEmpty)
                    Text('No online drivers right now.', style: TextStyle(color: subtleText(context)))
                  else
                    ..._availableDrivers.map((d) {
                      final id = d['driver_id'] as int;
                      final isFav = _favorites.any((f) => f['driver_id'] == id);
                      final isSel = _selectedDriverId == id;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 6),
                        decoration: BoxDecoration(
                          color: isSel ? softIconBg(context) : Colors.transparent,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: isSel ? kPrimaryBlue : cardBorder(context)),
                        ),
                        child: ListTile(
                          dense: true,
                          onTap: () => setState(() => _selectedDriverId = id),
                          leading: Icon(
                            isSel ? Icons.radio_button_checked : Icons.radio_button_off,
                            color: kPrimaryBlue,
                          ),
                          title: Text('${d['full_name']} ★${d['rating_avg']}',
                              style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('${d['vehicle']?['plate_number'] ?? ''} · ${d['distance_km'] ?? 0} km'),
                          trailing: IconButton(
                            icon: Icon(isFav ? Icons.favorite : Icons.favorite_border, color: Colors.redAccent),
                            onPressed: () => _toggleFavorite(id),
                          ),
                        ),
                      );
                    }),
                ],
                const SizedBox(height: 10),
                TextField(
                  controller: _notesCtrl,
                  decoration: InputDecoration(
                    hintText: 'Pickup note (optional)...',
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                    isDense: true,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),

          if (_fareEstimate != null)
            cleanCard(
              context,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(s.t('estimatedFare'), style: TextStyle(fontSize: 12, color: subtleText(context))),
                      Text(
                        '${_fareEstimate!['distance_km']} km',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  Text(
                    formatMMK(_fareEstimate!['estimated_fare']),
                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: kPrimaryBlue),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 14),
          pillPrimaryButton(
            label: s.t('bookNowBtn'),
            loading: _submitting,
            onPressed: _submitBooking,
          ),
        ],
      ),
    );
  }

  Widget _buildOrderTab(AppState s, List<dynamic> openBookings) {
    if (openBookings.isEmpty) {
      return Center(
        child: cleanCard(
          context,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              softIconTile(context, Icons.local_taxi_outlined),
              const SizedBox(height: 12),
              Text(s.t('noActiveOrder'), style: const TextStyle(fontWeight: FontWeight.w700)),
            ],
          ),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _refreshBookings,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: openBookings.length,
        itemBuilder: (_, i) {
          final b = openBookings[i] as Map<String, dynamic>;
          final driver = b['driver'] as Map<String, dynamic>?;
          final shareToken = b['share_token']?.toString();
          final status = b['status']?.toString() ?? 'pending';
          final pLat = double.tryParse((b['pickup_lat'] ?? '').toString());
          final pLng = double.tryParse((b['pickup_lng'] ?? '').toString());
          final dLat = double.tryParse((b['destination_lat'] ?? '').toString());
          final dLng = double.tryParse((b['destination_lng'] ?? '').toString());

          return Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: cleanCard(
              context,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (pLat != null && pLng != null) ...[
                    TaungooOsmMap(height: 165, pickupLat: pLat, pickupLng: pLng, destLat: dLat, destLng: dLng),
                    const SizedBox(height: 12),
                  ],
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Ride ${b['id']} · ${s.t('status_$status')}',
                          style: const TextStyle(fontWeight: FontWeight.w800, color: kPrimaryBlue)),
                      Text(formatMMK(b['estimated_fare']),
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text('From: ${b['pickup_address']}', style: const TextStyle(fontSize: 13)),
                  Text('To: ${b['destination_address']}', style: const TextStyle(fontSize: 13)),
                  if (b['scheduled_at'] != null)
                    Text('⏰ ${formatDateTime(b['scheduled_at'].toString())}',
                        style: const TextStyle(fontSize: 12, color: kPrimaryBlue, fontWeight: FontWeight.w700)),
                  if (b['pending_confirmation_status'] != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFFFCD34D)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'Driver requested: ${s.t('status_${b['pending_confirmation_status']}')}',
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF92400E)),
                          ),
                          const SizedBox(height: 8),
                          pillPrimaryButton(
                            label: '✓ Confirm (${s.t('status_${b['pending_confirmation_status']}')})',
                            onPressed: () => _confirmStatus(b['id'] as int),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (['accepted', 'driver_arrived', 'in_progress'].contains(status)) ...[
                    const SizedBox(height: 10),
                    SizedBox(
                      width: double.infinity,
                      child: pillPrimaryButton(
                        label: '🚨 Emergency SOS / Accident Alert',
                        color: const Color(0xFFDC2626),
                        onPressed: () => _sendSafetyAlert(b['id'] as int),
                      ),
                    ),
                  ],
                  Divider(height: 20, color: cardBorder(context)),
                  if (driver != null) ...[
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('${driver['full_name']} ★${driver['rating_avg']}',
                                style: const TextStyle(fontWeight: FontWeight.w700)),
                            Text('${driver['phone']} · ${driver['vehicle']?['plate_number'] ?? ''}',
                                style: TextStyle(fontSize: 12, color: subtleText(context))),
                          ],
                        ),
                        IconButton.filled(
                          onPressed: () => _callPhone(driver['phone'].toString()),
                          style: IconButton.styleFrom(backgroundColor: kPrimaryBlue),
                          icon: const Icon(Icons.phone, color: Colors.white),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                  ],
                  Row(
                    children: [
                      if (shareToken != null)
                        Expanded(
                          child: OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(shape: const StadiumBorder()),
                            onPressed: () async {
                              final url = '${s.api.origin.replaceFirst(':8000', ':5173')}/track/$shareToken';
                              await Clipboard.setData(ClipboardData(text: url));
                              _toast('Live Track Link copied!');
                            },
                            icon: const Icon(Icons.share, size: 16),
                            label: Text(s.t('shareLiveLink'), overflow: TextOverflow.ellipsis),
                          ),
                        ),
                      if (['pending', 'accepted'].contains(status)) ...[
                        const SizedBox(width: 8),
                        TextButton(
                          onPressed: () => _cancelBooking(b['id'] as int),
                          child: Text(s.t('cancel'), style: const TextStyle(color: Colors.red)),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildOfflineCallTab(AppState s) {
    final cats = s.offlineDirectory;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        cleanCard(
          context,
          child: Row(
            children: [
              softIconTile(context, Icons.wifi_off_rounded),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(s.t('offlineTitle'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
                    const SizedBox(height: 3),
                    Text(s.t('offlineSub'), style: TextStyle(fontSize: 12, color: subtleText(context))),
                    if (s.directorySyncedAt != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Text(
                          'Last Sync: ${formatDateTime(s.directorySyncedAt)}',
                          style: const TextStyle(fontSize: 11, color: kPrimaryBlue, fontWeight: FontWeight.w700),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        TextField(
          onChanged: (v) => setState(() => _offlineSearch = v),
          decoration: InputDecoration(
            hintText: 'Search driver name, phone, plate...',
            prefixIcon: const Icon(Icons.search),
            filled: true,
            fillColor: cardBg(context),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(18)),
            isDense: true,
          ),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: const Text('All'),
                  selected: _offlineCatFilter == 'all',
                  selectedColor: softIconBg(context),
                  onSelected: (_) => setState(() => _offlineCatFilter = 'all'),
                ),
              ),
              ...cats.map((c) {
                final id = c['vehicle_type_id'].toString();
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text('${vehicleIcons[c['vehicle_type_code']] ?? '🚗'} ${c['vehicle_type_name']}'),
                    selected: _offlineCatFilter == id,
                    selectedColor: softIconBg(context),
                    onSelected: (_) => setState(() => _offlineCatFilter = id),
                  ),
                );
              }),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (cats.isEmpty)
          cleanCard(
            context,
            child: const Center(child: Text('Connect once to sync verified drivers for offline use.')),
          )
        else
          ...cats
              .where((c) => _offlineCatFilter == 'all' || c['vehicle_type_id'].toString() == _offlineCatFilter)
              .map((cat) {
            final q = _offlineSearch.trim().toLowerCase();
            final drivers = ((cat['drivers'] as List?) ?? []).where((d) {
              if (q.isEmpty) return true;
              return d['full_name'].toString().toLowerCase().contains(q) ||
                  d['phone'].toString().toLowerCase().contains(q) ||
                  (d['plate_number'] ?? '').toString().toLowerCase().contains(q);
            }).toList();
            return Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: cleanCard(
                context,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${vehicleIcons[cat['vehicle_type_code']] ?? '🚗'} ${cat['vehicle_type_name']} (${drivers.length})',
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                    ),
                    Divider(height: 18, color: cardBorder(context)),
                    if (drivers.isEmpty)
                      Text('No drivers in this category.', style: TextStyle(color: subtleText(context)))
                    else
                      ...drivers.map((d) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text('${d['full_name']} ★${d['rating_avg']}',
                                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                            subtitle: Text('${d['phone']} · ${d['plate_number'] ?? ''}'),
                            trailing: FilledButton.icon(
                              onPressed: () => _callPhone(d['phone'].toString()),
                              style: FilledButton.styleFrom(
                                backgroundColor: kPrimaryBlue,
                                shape: const StadiumBorder(),
                                padding: const EdgeInsets.symmetric(horizontal: 14),
                              ),
                              icon: const Icon(Icons.phone, size: 15),
                              label: Text(s.t('callNow')),
                            ),
                          )),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildHistoryTab(AppState s) {
    if (_bookings.isEmpty) {
      return Center(child: cleanCard(context, child: const Text('No trip history yet.')));
    }
    return RefreshIndicator(
      onRefresh: _refreshBookings,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _bookings.length,
        itemBuilder: (_, i) {
          final b = _bookings[i] as Map<String, dynamic>;
          final status = b['status']?.toString() ?? '';
          return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: cleanCard(
              context,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('${b['id']} · ${s.t('status_$status')}',
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      Text(formatMMK(b['final_fare'] ?? b['estimated_fare']),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: kPrimaryBlue)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text('${b['pickup_address']} → ${b['destination_address']}', style: const TextStyle(fontSize: 12.5)),
                  Text(formatDateTime(b['created_at']?.toString()),
                      style: TextStyle(fontSize: 11, color: subtleText(context))),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildSettingsTab(AppState s) {
    final u = s.user ?? {};
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // Exact reference-style Dark Mode + [ EN | ✓ MM ] card
        settingsPreferenceCard(context, s),
        const SizedBox(height: 16),

        // Sync Offline Directory Card (matching reference "App Update" card style)
        cleanCard(
          context,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  softIconTile(context, Icons.cloud_download_outlined),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          s.lang == 'my' ? 'Offline ယာဉ်မောင်းစာရင်း' : 'Offline Driver Sync',
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          s.t('offlineSub'),
                          style: TextStyle(fontSize: 13, color: subtleText(context), height: 1.4),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),
              pillPrimaryButton(
                label: s.lang == 'my' ? 'စာရင်း Update စစ်ဆေးမည်' : 'Sync Offline Drivers Now',
                onPressed: () async {
                  await s.syncOfflineDirectory();
                  _toast('Offline driver directory updated!');
                },
              ),
              if (s.directorySyncedAt != null) ...[
                const SizedBox(height: 12),
                Text(
                  'Last Sync: ${formatDateTime(s.directorySyncedAt)}',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 11.5, color: subtleText(context)),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),

        // User Profile & Logout Card
        cleanCard(
          context,
          child: Column(
            children: [
              const GoTaungooLogo(size: 62, showShadow: false),
              const SizedBox(height: 10),
              Text(u['full_name']?.toString() ?? '', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
              Text(u['phone']?.toString() ?? '', style: TextStyle(color: subtleText(context))),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: s.logout,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFFDC2626),
                    side: const BorderSide(color: Color(0xFFFECACA)),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                    shape: const StadiumBorder(),
                  ),
                  icon: const Icon(Icons.logout_rounded, size: 18),
                  label: Text(s.t('logout'), style: const TextStyle(fontWeight: FontWeight.w700)),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
