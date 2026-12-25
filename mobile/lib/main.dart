import 'package:flutter/material.dart';
import 'core/app_state.dart';
import 'screens/auth/login_screen.dart';
import 'screens/customer/customer_shell.dart';
import 'screens/driver/driver_shell.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const GoTaungooApp());
}

class GoTaungooApp extends StatefulWidget {
  const GoTaungooApp({super.key});

  @override
  State<GoTaungooApp> createState() => _GoTaungooAppState();
}

class _GoTaungooAppState extends State<GoTaungooApp> {
  final AppState _state = AppState();

  @override
  void initState() {
    super.initState();
    _state.init();
  }

  @override
  Widget build(BuildContext context) {
    const primaryBlue = Color(0xFF059669);

    return AnimatedBuilder(
      animation: _state,
      builder: (context, _) {
        return MaterialApp(
          title: 'GoTaungoo',
          debugShowCheckedModeBanner: false,
          themeMode: _state.darkMode ? ThemeMode.dark : ThemeMode.light,
          theme: ThemeData(
            useMaterial3: true,
            brightness: Brightness.light,
            colorScheme: ColorScheme.fromSeed(
              seedColor: primaryBlue,
              primary: primaryBlue,
              surface: Colors.white,
            ),
            scaffoldBackgroundColor: const Color(0xFFF5F7FA),
            appBarTheme: const AppBarTheme(
              backgroundColor: Color(0xFFF5F7FA),
              surfaceTintColor: Colors.transparent,
              elevation: 0,
              foregroundColor: Color(0xFF111827),
            ),
          ),
          darkTheme: ThemeData(
            useMaterial3: true,
            brightness: Brightness.dark,
            colorScheme: ColorScheme.fromSeed(
              seedColor: primaryBlue,
              brightness: Brightness.dark,
              primary: const Color(0xFF10B981),
            ),
            scaffoldBackgroundColor: const Color(0xFF0F172A),
            appBarTheme: const AppBarTheme(
              backgroundColor: Color(0xFF0F172A),
              surfaceTintColor: Colors.transparent,
              elevation: 0,
              foregroundColor: Colors.white,
            ),
          ),
          home: !_state.initialized
              ? const Scaffold(
                  body: Center(child: CircularProgressIndicator(color: primaryBlue)),
                )
              : !_state.isLoggedIn
                  ? LoginScreen(state: _state)
                  : _state.role == 'driver'
                      ? DriverShell(state: _state)
                      : _state.role == 'customer'
                          ? CustomerShell(state: _state)
                          : Scaffold(
                              body: Center(
                                child: Padding(
                                  padding: const EdgeInsets.all(24),
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(Icons.admin_panel_settings, size: 56, color: primaryBlue),
                                      const SizedBox(height: 12),
                                      const Text(
                                        'Admin accounts use the Web Admin Dashboard.',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                                      ),
                                      const SizedBox(height: 16),
                                      FilledButton(
                                        onPressed: _state.logout,
                                        child: Text(_state.t('logout')),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
        );
      },
    );
  }
}
