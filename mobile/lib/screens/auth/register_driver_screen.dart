import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import '../../core/app_state.dart';

class RegisterDriverScreen extends StatefulWidget {
  final AppState state;
  const RegisterDriverScreen({super.key, required this.state});

  @override
  State<RegisterDriverScreen> createState() => _RegisterDriverScreenState();
}

class _RegisterDriverScreenState extends State<RegisterDriverScreen> {
  int _step = 0; // 0=Personal, 1=License, 2=Vehicle
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  String _licenseType = 'A';
  final _licenseNumCtrl = TextEditingController();
  final _issueCtrl = TextEditingController(text: '2024-01-01');
  final _expiryCtrl = TextEditingController(text: '2029-01-01');

  List<dynamic> _vehicleTypes = [];
  int? _selectedVtId;
  final _brandCtrl = TextEditingController(text: 'Honda');
  final _modelCtrl = TextEditingController();
  final _plateCtrl = TextEditingController();
  final _colorCtrl = TextEditingController(text: 'Red');

  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadVehicleTypes();
  }

  Future<void> _loadVehicleTypes() async {
    try {
      final data = await widget.state.api.get('/customer/vehicle-types');
      if (data is List && mounted) {
        setState(() {
          _vehicleTypes = data;
          if (data.isNotEmpty) _selectedVtId = data.first['id'] as int;
        });
      }
    } catch (_) {}
  }

  bool _isVehicleAllowedForLicense(String vtCode) {
    if (_licenseType == 'A') return vtCode == 'motorcycle';
    if (_licenseType == 'C') return vtCode == 'motorcycle' || vtCode == 'three_wheeler';
    return true; // B, D, E allow all
  }

  Future<void> _submit() async {
    if (_passCtrl.text != _confirmCtrl.text) {
      setState(() => _error = 'Passwords do not match.');
      return;
    }
    final selectedVt = _vehicleTypes.firstWhere(
      (v) => v['id'] == _selectedVtId,
      orElse: () => null,
    );
    if (selectedVt != null && !_isVehicleAllowedForLicense(selectedVt['code'].toString())) {
      setState(() => _error =
          'License type $_licenseType cannot operate ${selectedVt['name']}. Choose a matching vehicle.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.state.api.postMultipart(
        '/auth/register/driver',
        fields: {
          'full_name': _nameCtrl.text.trim(),
          'phone': _phoneCtrl.text.trim(),
          'email': _emailCtrl.text.trim(),
          'address': _addressCtrl.text.trim(),
          'password': _passCtrl.text,
          'confirm_password': _confirmCtrl.text,
          'license_type': _licenseType,
          'license_number': _licenseNumCtrl.text.trim(),
          'license_issue_date': _issueCtrl.text.trim(),
          'license_expiry_date': _expiryCtrl.text.trim(),
          'vehicle_type_id': (_selectedVtId ?? 1).toString(),
          'vehicle_brand': _brandCtrl.text.trim(),
          'vehicle_model': _modelCtrl.text.trim(),
          'plate_number': _plateCtrl.text.trim(),
          'vehicle_color': _colorCtrl.text.trim(),
        },
      ) as Map<String, dynamic>;
      final token = res['access_token']?.toString() ?? '';
      final user = Map<String, dynamic>.from(res['user'] as Map);
      await widget.state.setSession(token, user);
      if (mounted) Navigator.pop(context);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    return Scaffold(
      appBar: AppBar(title: Text(s.t('registerDriver'))),
      body: Column(
        children: [
          LinearProgressIndicator(
            value: (_step + 1) / 3,
            color: const Color(0xFF059669),
            backgroundColor: const Color(0xFFE2E8F0),
            minHeight: 6,
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  _step == 0
                      ? 'Step A / 3 · Personal Info'
                      : _step == 1
                          ? 'Step B / 3 · Driving License'
                          : 'Step C / 3 · Vehicle Info',
                  style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF047857)),
                ),
                Text('${((_step + 1) / 3 * 100).round()}%', style: const TextStyle(fontWeight: FontWeight.bold)),
              ],
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF2F2),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(_error!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
              ),
            ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: _step == 0
                  ? Column(
                      children: [
                        _f(_nameCtrl, s.t('fullName')),
                        _f(_phoneCtrl, s.t('phone'), type: TextInputType.phone),
                        _f(_emailCtrl, s.t('emailOptional')),
                        _f(_addressCtrl, s.t('address')),
                        _f(_passCtrl, s.t('password'), obscure: true),
                        _f(_confirmCtrl, s.t('confirmPassword'), obscure: true),
                      ],
                    )
                  : _step == 1
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            DropdownButtonFormField<String>(
                              initialValue: _licenseType,
                              decoration: InputDecoration(
                                labelText: s.t('licenseType'),
                                border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
                              ),
                              items: const [
                                DropdownMenuItem(value: 'A', child: Text('A — Motorcycle Only')),
                                DropdownMenuItem(value: 'C', child: Text('C — Three-Wheeler / Moto')),
                                DropdownMenuItem(value: 'B', child: Text('B — Private / Taxi / All')),
                                DropdownMenuItem(value: 'D', child: Text('D — Commercial / All')),
                                DropdownMenuItem(value: 'E', child: Text('E — Heavy / All')),
                              ],
                              onChanged: (v) => setState(() => _licenseType = v ?? 'A'),
                            ),
                            const SizedBox(height: 12),
                            _f(_licenseNumCtrl, s.t('licenseNumber')),
                            _f(_issueCtrl, s.t('issueDate')),
                            _f(_expiryCtrl, s.t('expiryDate')),
                          ],
                        )
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (_vehicleTypes.isNotEmpty)
                              DropdownButtonFormField<int>(
                                initialValue: _selectedVtId,
                                decoration: InputDecoration(
                                  labelText: s.t('vehicleType'),
                                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
                                ),
                                items: _vehicleTypes.map<DropdownMenuItem<int>>((vt) {
                                  final allowed = _isVehicleAllowedForLicense(vt['code'].toString());
                                  return DropdownMenuItem<int>(
                                    value: vt['id'] as int,
                                    enabled: allowed,
                                    child: Text(
                                      allowed ? vt['name'].toString() : '${vt['name']} (Locked for $_licenseType)',
                                      style: TextStyle(color: allowed ? Colors.black87 : Colors.grey),
                                    ),
                                  );
                                }).toList(),
                                onChanged: (v) => setState(() => _selectedVtId = v),
                              ),
                            const SizedBox(height: 12),
                            _f(_brandCtrl, 'Brand (e.g. Honda / Toyota)'),
                            _f(_modelCtrl, s.t('vehicleModel')),
                            _f(_plateCtrl, s.t('plateNumber')),
                            _f(_colorCtrl, 'Color'),
                          ],
                        ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                if (_step > 0)
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => setState(() => _step--),
                      child: Text(s.t('back')),
                    ),
                  ),
                if (_step > 0) const SizedBox(width: 12),
                Expanded(
                  child: FilledButton(
                    onPressed: _loading
                        ? null
                        : () {
                            if (_step < 2) {
                              setState(() {
                                _error = null;
                                _step++;
                              });
                            } else {
                              _submit();
                            }
                          },
                    style: FilledButton.styleFrom(backgroundColor: const Color(0xFF059669)),
                    child: _loading
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : Text(_step < 2 ? s.t('next') : s.t('submit')),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _f(TextEditingController c, String label, {bool obscure = false, TextInputType? type}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: c,
        obscureText: obscure,
        keyboardType: type,
        decoration: InputDecoration(
          labelText: label,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
        ),
      ),
    );
  }
}
