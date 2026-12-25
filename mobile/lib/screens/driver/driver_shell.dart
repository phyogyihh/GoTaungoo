import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/accident_sensor.dart';
import '../../core/api_client.dart';
import '../../core/app_state.dart';
import '../../core/location_service.dart';
import '../../core/taungoo_data.dart';
import '../../widgets/clean_ui.dart';
import '../../widgets/gotaungoo_logo.dart';
import '../../widgets/taungoo_osm_map.dart';

class DriverShell extends StatefulWidget {
  final AppState state;
  const DriverShell({super.key, required this.state});

  @override
  State<DriverShell> createState() => _DriverShellState();
}

class _DriverShellState extends State<DriverShell> {
  int _tabIndex = 0; // 0=Orders, 1=Schedule Queue, 2=Map/Vehicle, 3=Settings
  Map<String, dynamic>? _profile;
  List<dynamic> _requests = [];
  List<dynamic> _trips = [];
  bool _loading = true;
  bool _locatingGps = false;
  bool _toggling = false;
  bool _accidentDialogOpen = false;
  StreamSubscription<AccidentEvent>? _sensorSub;

  @override
  void initState() {
    super.initState();
    widget.state.addListener(_onStateChanged);
    _loadAll();
    _syncDriverGps(silent: true);
    _sensorSub = AccidentSensorService.stream.listen(_onAccidentDetected);
  }

  @override
  void dispose() {
    _sensorSub?.cancel();
    widget.state.removeListener(_onStateChanged);
    super.dispose();
  }

  void _onAccidentDetected(AccidentEvent ev) {
    if (!mounted || _accidentDialogOpen) return;
    final active = _trips.firstWhere(
      (t) => ['accepted', 'driver_arrived', 'in_progress'].contains(t['status']),
      orElse: () => null,
    );
    if (active == null) return;
    _accidentDialogOpen = true;
    showAccidentCountdownDialog(
      context: context,
      gForce: ev.gForce,
      tiltDeg: ev.tiltDeg,
      onSendSos: () => _sendDriverSafetyAlert(
        active['id'] as int,
        alertType: 'accident_sensor',
        gForce: ev.gForce,
        tiltDeg: ev.tiltDeg,
      ),
    ).whenComplete(() => _accidentDialogOpen = false);
  }

  Future<void> _sendDriverSafetyAlert(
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
          'latitude': pos?.lat,
          'longitude': pos?.lng,
          'g_force': gForce,
          'tilt_deg': tiltDeg,
        },
      );
      _toast('🚨 Emergency Alert sent to GoTaungoo Admin!');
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
      _loadAll(silent: true);
    }
    setState(() {});
  }

  Future<void> _syncDriverGps({bool silent = false}) async {
    setState(() => _locatingGps = true);
    final pos = await LocationService.getCurrentLocation();
    if (!mounted) return;
    setState(() => _locatingGps = false);
    if (pos == null) {
      if (!silent) _toast('Please allow Location access and turn on GPS.', isError: true);
      return;
    }
    await _updateLatLng(pos.lat, pos.lng, 'Real GPS (${pos.lat}, ${pos.lng})');
  }

  Future<void> _loadAll({bool silent = false}) async {
    if (!silent) setState(() => _loading = true);
    try {
      final prof = await widget.state.api.get('/driver/profile') as Map<String, dynamic>;
      final reqs = await widget.state.api.get('/driver/requests') as List;
      final trps = await widget.state.api.get('/driver/trips') as List;
      if (mounted) {
        setState(() {
          _profile = prof;
          _requests = reqs;
          _trips = trps;
        });
      }
    } on ApiException catch (e) {
      if (!silent) _toast(e.message, isError: true);
    } finally {
      if (mounted && !silent) setState(() => _loading = false);
    }
  }

  Future<void> _toggleOnline() async {
    if (_profile == null) return;
    setState(() => _toggling = true);
    try {
      final next = !(_profile!['is_online'] == true);
      await widget.state.api.patch('/driver/status', body: {'is_online': next});
      await _loadAll(silent: true);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    } finally {
      if (mounted) setState(() => _toggling = false);
    }
  }

  Future<void> _acceptRequest(int reqId) async {
    try {
      await widget.state.api.post('/driver/requests/$reqId/accept');
      _toast('Ride accepted!');
      await _loadAll(silent: true);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _rejectRequest(int reqId) async {
    try {
      await widget.state.api.post('/driver/requests/$reqId/reject');
      _toast('Ride rejected.');
      await _loadAll(silent: true);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _updateTripStatus(int bookingId, String status) async {
    try {
      await widget.state.api.patch('/driver/trips/$bookingId/status', body: {'status': status});
      _toast('Trip updated: $status');
      await _loadAll(silent: true);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _updateLatLng(double lat, double lng, String label) async {
    try {
      await widget.state.api.put('/driver/location', body: {'lat': lat, 'lng': lng});
      _toast('Location updated: $label');
      await _loadAll(silent: true);
    } on ApiException catch (e) {
      _toast(e.message, isError: true);
    }
  }

  Future<void> _callPhone(String phone) async {
    final uri = Uri(scheme: 'tel', path: phone);
    if (await canLaunchUrl(uri)) await launchUrl(uri);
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

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final isOnline = _profile?['is_online'] == true;
    final approved = _profile?['approval_status'] == 'approved';

    final nowRequests = _requests.where((r) => r['booking']?['scheduled_at'] == null).toList();
    final schedRequests = _requests.where((r) => r['booking']?['scheduled_at'] != null).toList();
    final activeNowTrips = _trips
        .where((t) => ['accepted', 'driver_arrived', 'in_progress'].contains(t['status']) && t['scheduled_at'] == null)
        .toList();
    final confirmedScheduled = _trips
        .where((t) => ['accepted', 'driver_arrived', 'in_progress'].contains(t['status']) && t['scheduled_at'] != null)
        .toList();

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            const GoTaungooLogo(size: 32, showShadow: false),
            const SizedBox(width: 10),
            const Text('Driver', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20)),
          ],
        ),
        actions: [
          if (approved)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: FilledButton.icon(
                onPressed: _toggling ? null : _toggleOnline,
                style: FilledButton.styleFrom(
                  backgroundColor: isOnline ? kPrimaryBlue : const Color(0xFF64748B),
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                ),
                icon: Icon(isOnline ? Icons.power_settings_new : Icons.power_off, size: 15),
                label: Text(isOnline ? s.t('online') : s.t('offline'), style: const TextStyle(fontSize: 12)),
              ),
            ),
          IconButton(icon: const Icon(Icons.refresh_rounded), onPressed: _loadAll),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: kPrimaryBlue))
          : IndexedStack(
              index: _tabIndex,
              children: [
                _buildOrdersTab(s, approved, activeNowTrips, nowRequests),
                _buildScheduleTab(s, confirmedScheduled, schedRequests),
                _buildVehicleTab(s),
                _buildSettingsTab(s),
              ],
            ),
      bottomNavigationBar: cleanBottomNav(
        context: context,
        currentIndex: _tabIndex,
        onTap: (i) => setState(() => _tabIndex = i),
        items: [
          CleanNavItem(Icons.notifications_none_rounded, badgeCount: nowRequests.length),
          CleanNavItem(Icons.schedule_rounded, badgeCount: schedRequests.length + confirmedScheduled.length),
          const CleanNavItem(Icons.map_outlined),
          const CleanNavItem(Icons.settings_outlined),
        ],
      ),
    );
  }

  Widget _buildOrdersTab(AppState s, bool approved, List<dynamic> activeTrips, List<dynamic> nowRequests) {
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (!approved)
            Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: cleanCard(
                context,
                child: Row(
                  children: [
                    softIconTile(context, Icons.hourglass_top_rounded, color: const Color(0xFFD97706)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(s.t('pendingApproval'), style: const TextStyle(fontWeight: FontWeight.w700)),
                    ),
                  ],
                ),
              ),
            ),
          ...activeTrips.map((tr) => _tripActionCard(s, tr as Map<String, dynamic>)),
          const SizedBox(height: 6),
          Text('${s.t('tabRequests')} (${nowRequests.length})',
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 10),
          if (nowRequests.isEmpty)
            cleanCard(context, child: const Center(child: Text('No incoming ride requests right now.')))
          else
            ...nowRequests.map((r) => _requestCard(s, r as Map<String, dynamic>)),
        ],
      ),
    );
  }

  Widget _buildScheduleTab(AppState s, List<dynamic> confirmed, List<dynamic> pendingReqs) {
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('Confirmed Queue (${confirmed.length})',
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 10),
          if (confirmed.isEmpty)
            cleanCard(context, child: Text('No confirmed scheduled rides.', style: TextStyle(color: subtleText(context))))
          else
            ...confirmed.map((tr) => _tripActionCard(s, tr as Map<String, dynamic>)),
          const SizedBox(height: 18),
          Text('Incoming Scheduled (${pendingReqs.length})',
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 10),
          if (pendingReqs.isEmpty)
            cleanCard(context, child: Text('No incoming scheduled requests.', style: TextStyle(color: subtleText(context))))
          else
            ...pendingReqs.map((r) => _requestCard(s, r as Map<String, dynamic>)),
        ],
      ),
    );
  }

  Widget _tripActionCard(AppState s, Map<String, dynamic> tr) {
    final status = tr['status']?.toString() ?? '';
    final customer = tr['customer'] as Map<String, dynamic>?;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          gradient: const LinearGradient(colors: [Color(0xFF064E3B), Color(0xFF059669)]),
          borderRadius: BorderRadius.circular(24),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Ride ${tr['id']} · ${s.t('status_$status')}',
                    style: const TextStyle(color: Color(0xFFA7F3D0), fontWeight: FontWeight.w700)),
                Text(formatMMK(tr['estimated_fare']),
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
              ],
            ),
            const SizedBox(height: 6),
            Text('${tr['pickup_address']} → ${tr['destination_address']}',
                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14)),
            if (tr['scheduled_at'] != null)
              Text('⏰ ${formatDateTime(tr['scheduled_at'].toString())}',
                  style: const TextStyle(color: Color(0xFFFDE68A), fontSize: 12, fontWeight: FontWeight.bold)),
            if (customer != null)
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('${customer['full_name']} (${customer['phone']})',
                      style: const TextStyle(color: Colors.white70, fontSize: 12.5)),
                  IconButton(
                    onPressed: () => _callPhone(customer['phone'].toString()),
                    icon: const Icon(Icons.phone, color: Colors.white),
                  ),
                ],
              ),
            const SizedBox(height: 8),
            if (tr['pending_confirmation_status'] != null)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                margin: const EdgeInsets.only(bottom: 8),
                decoration: BoxDecoration(
                  color: Colors.amber.withValues(alpha: 0.25),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '⏳ Waiting for customer confirmation (${s.t('status_${tr['pending_confirmation_status']}')})',
                  style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                ),
              ),
            if (tr['pending_confirmation_status'] == null)
              Wrap(
                spacing: 8,
                children: [
                  if (status == 'accepted')
                    FilledButton(
                      onPressed: () => _updateTripStatus(tr['id'] as int, 'driver_arrived'),
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: kPrimaryBlue,
                        shape: const StadiumBorder(),
                      ),
                      child: Text(s.t('arrived')),
                    ),
                  if (status == 'accepted' || status == 'driver_arrived')
                    FilledButton(
                      onPressed: () => _updateTripStatus(tr['id'] as int, 'in_progress'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF10B981),
                        shape: const StadiumBorder(),
                      ),
                      child: Text(s.t('startTrip')),
                    ),
                  if (status == 'in_progress')
                    FilledButton(
                      onPressed: () => _updateTripStatus(tr['id'] as int, 'completed'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFF59E0B),
                        shape: const StadiumBorder(),
                      ),
                      child: Text(s.t('completeTrip')),
                    ),
                  FilledButton(
                    onPressed: () => _sendDriverSafetyAlert(tr['id'] as int),
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFFDC2626),
                      shape: const StadiumBorder(),
                    ),
                    child: const Text('🚨 SOS'),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Widget _requestCard(AppState s, Map<String, dynamic> req) {
    final b = (req['booking'] as Map<String, dynamic>?) ?? {};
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
                Text('Booking ${b['id']}', style: const TextStyle(fontWeight: FontWeight.w800)),
                Text(formatMMK(b['estimated_fare']),
                    style: const TextStyle(fontWeight: FontWeight.w800, color: kPrimaryBlue)),
              ],
            ),
            const SizedBox(height: 6),
            Text('${b['pickup_address']} → ${b['destination_address']}',
                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
            if (b['scheduled_at'] != null)
              Text('⏰ ${formatDateTime(b['scheduled_at'].toString())}',
                  style: const TextStyle(fontSize: 12, color: kPrimaryBlue, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: pillPrimaryButton(
                    label: s.t('accept'),
                    onPressed: () => _acceptRequest(req['id'] as int),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: const StadiumBorder(),
                    ),
                    onPressed: () => _rejectRequest(req['id'] as int),
                    child: Text(s.t('reject')),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVehicleTab(AppState s) {
    final v = _profile?['vehicle'] as Map<String, dynamic>?;
    final loc = _profile?['location'] as Map<String, dynamic>?;
    final curLat = double.tryParse((loc?['lat'] ?? '18.9431').toString()) ?? 18.9431;
    final curLng = double.tryParse((loc?['lng'] ?? '96.4342').toString()) ?? 96.4342;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TaungooOsmMap(
          height: 220,
          pickupLat: curLat,
          pickupLng: curLng,
          pinModeLabel: 'Tap Map: Update My Location',
          onTapMap: (lat, lng) => _updateLatLng(lat, lng, '($lat, $lng)'),
        ),
        const SizedBox(height: 12),
        pillPrimaryButton(
          label: s.t('detectGps'),
          icon: Icons.gps_fixed,
          loading: _locatingGps,
          onPressed: () => _syncDriverGps(),
        ),
        const SizedBox(height: 14),
        cleanCard(
          context,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(s.t('tabVehicle'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
              Divider(height: 18, color: cardBorder(context)),
              if (v == null)
                const Text('No vehicle info registered.')
              else ...[
                Text('Type: ${v['vehicle_type']?['name'] ?? '-'}'),
                Text('Model: ${v['brand'] ?? ''} ${v['model'] ?? ''} (${v['color'] ?? ''})'),
                Text('Plate: ${v['plate_number'] ?? '-'}',
                    style: const TextStyle(fontWeight: FontWeight.w800, color: kPrimaryBlue)),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        cleanCard(
          context,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Quick Move to Taungoo Landmark', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              ...taungooLandmarks.map(
                (lm) => ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  leading: softIconTile(context, Icons.location_on_outlined),
                  title: Text(lm.name),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _updateLatLng(lm.lat, lm.lng, lm.name),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildSettingsTab(AppState s) {
    final u = s.user ?? {};
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        settingsPreferenceCard(context, s),
        const SizedBox(height: 16),
        cleanCard(
          context,
          child: Column(
            children: [
              const GoTaungooLogo(size: 62, showShadow: false),
              const SizedBox(height: 10),
              Text(u['full_name']?.toString() ?? '', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              Text(u['phone']?.toString() ?? '', style: TextStyle(color: subtleText(context))),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                children: [
                  Text('★ ${_profile?['rating_avg'] ?? 5.0}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  Text('${_profile?['total_trips'] ?? 0} trips', style: const TextStyle(fontWeight: FontWeight.w700)),
                  Text(formatMMK(_profile?['total_earnings']),
                      style: const TextStyle(fontWeight: FontWeight.w800, color: kPrimaryBlue)),
                ],
              ),
              const SizedBox(height: 16),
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
