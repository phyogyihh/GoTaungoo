import 'package:flutter/material.dart';
import '../../core/api_client.dart';
import '../../core/app_state.dart';
import '../../widgets/clean_ui.dart';
import '../../widgets/gotaungoo_logo.dart';
import 'register_customer_screen.dart';
import 'register_driver_screen.dart';

class LoginScreen extends StatefulWidget {
  final AppState state;
  const LoginScreen({super.key, required this.state});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _loading = false;
  bool _obscure = true;
  String? _error;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final id = _identifierCtrl.text.trim();
    final pw = _passwordCtrl.text;
    if (id.isEmpty || pw.isEmpty) {
      setState(() => _error = 'Please enter phone/email and password.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.state.api.post(
        '/auth/login',
        body: {'identifier': id, 'password': pw},
      ) as Map<String, dynamic>;
      final token = res['access_token']?.toString() ?? '';
      final user = Map<String, dynamic>.from(res['user'] as Map);
      await widget.state.setSession(token, user);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openServerDialog() {
    final ctrl = TextEditingController(text: widget.state.baseUrl);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text(widget.state.t('serverSettings'), style: const TextStyle(fontWeight: FontWeight.w800)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Emulator: http://10.0.2.2:8000/api\nReal Phone: http://192.168.20.232:8000/api',
              style: TextStyle(fontSize: 12, color: Colors.black54),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: ctrl,
              decoration: InputDecoration(
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(widget.state.t('cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: kPrimaryBlue, shape: const StadiumBorder()),
            onPressed: () async {
              await widget.state.setBaseUrl(ctrl.text);
              if (ctx.mounted) Navigator.pop(ctx);
            },
            child: Text(widget.state.t('save')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    s.t('appTitle'),
                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900),
                  ),
                  Row(
                    children: [
                      InkWell(
                        onTap: s.toggleLang,
                        borderRadius: BorderRadius.circular(999),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
                          decoration: BoxDecoration(
                            color: softIconBg(context),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.translate_rounded, size: 15, color: kPrimaryBlue),
                              const SizedBox(width: 5),
                              Text(
                                s.lang == 'my' ? 'EN' : 'MM',
                                style: const TextStyle(color: kPrimaryBlue, fontWeight: FontWeight.w700, fontSize: 12),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      InkWell(
                        onTap: _openServerDialog,
                        borderRadius: BorderRadius.circular(999),
                        child: softIconTile(context, Icons.settings_outlined),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 28),
              const Center(child: GoTaungooLogo(size: 76)),
              const SizedBox(height: 14),
              Text(
                s.t('tagline'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 14, color: subtleText(context)),
              ),
              const SizedBox(height: 24),
              cleanCard(
                context,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_error != null)
                      Container(
                        padding: const EdgeInsets.all(12),
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF2F2),
                          borderRadius: BorderRadius.circular(14),
                        ),
                        child: Text(_error!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12.5)),
                      ),
                    TextField(
                      controller: _identifierCtrl,
                      decoration: InputDecoration(
                        labelText: s.t('phoneOrEmail'),
                        prefixIcon: const Icon(Icons.phone_android_rounded, color: kPrimaryBlue),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _passwordCtrl,
                      obscureText: _obscure,
                      decoration: InputDecoration(
                        labelText: s.t('password'),
                        prefixIcon: const Icon(Icons.lock_outline_rounded, color: kPrimaryBlue),
                        suffixIcon: IconButton(
                          icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                          onPressed: () => setState(() => _obscure = !_obscure),
                        ),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                      ),
                    ),
                    const SizedBox(height: 18),
                    pillPrimaryButton(
                      label: s.t('login'),
                      loading: _loading,
                      onPressed: _submit,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              cleanCard(
                context,
                padding: const EdgeInsets.all(14),
                child: Column(
                  children: [
                    ListTile(
                      leading: softIconTile(context, Icons.person_add_alt_1_rounded),
                      title: Text(s.t('registerCustomer'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => RegisterCustomerScreen(state: s)),
                      ),
                    ),
                    Divider(height: 8, color: cardBorder(context)),
                    ListTile(
                      leading: softIconTile(context, Icons.local_taxi_rounded),
                      title: Text(s.t('registerDriver'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => RegisterDriverScreen(state: s)),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'Server: ${s.baseUrl}',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11, color: subtleText(context)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
