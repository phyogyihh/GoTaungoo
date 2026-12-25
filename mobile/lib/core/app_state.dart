import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'api_client.dart';
import 'translations.dart';

class AppState extends ChangeNotifier {
  late final ApiClient api;
  File? _storeFile;
  Map<String, dynamic> _store = {};

  String _lang = 'my';
  bool _darkMode = false;
  String _baseUrl = 'http://10.0.2.2:8000/api';
  String? _token;
  Map<String, dynamic>? _user;
  bool _initialized = false;

  List<dynamic> _offlineDirectory = [];
  String? _directorySyncedAt;
  bool _isOffline = false;

  WebSocketChannel? _ws;
  Timer? _wsReconnectTimer;
  Map<String, dynamic>? _lastWsEvent;
  String? _wsToastMessage;

  AppState() {
    api = ApiClient(baseUrl: _baseUrl);
  }

  bool get initialized => _initialized;
  String get lang => _lang;
  bool get darkMode => _darkMode;
  String get baseUrl => _baseUrl;
  String? get token => _token;
  Map<String, dynamic>? get user => _user;
  bool get isLoggedIn => _token != null && _user != null;
  String get role => (_user?['role'] ?? '').toString();
  List<dynamic> get offlineDirectory => _offlineDirectory;
  String? get directorySyncedAt => _directorySyncedAt;
  bool get isOffline => _isOffline;
  Map<String, dynamic>? get lastWsEvent => _lastWsEvent;
  String? get wsToastMessage => _wsToastMessage;

  String t(String key) {
    return kTranslations[_lang]?[key] ?? kTranslations['en']?[key] ?? key;
  }

  void clearWsToast() {
    _wsToastMessage = null;
    notifyListeners();
  }

  Future<void> _persist() async {
    if (_storeFile == null) return;
    try {
      await _storeFile!.writeAsString(jsonEncode(_store));
    } catch (_) {}
  }

  Future<void> init() async {
    try {
      final dir = await getApplicationDocumentsDirectory();
      _storeFile = File('${dir.path}/gotaungoo_state.json');
      if (await _storeFile!.exists()) {
        final raw = await _storeFile!.readAsString();
        _store = jsonDecode(raw) as Map<String, dynamic>;
      }
    } catch (_) {
      _store = {};
    }

    _lang = (_store['lang'] ?? 'my').toString();
    _darkMode = _store['darkMode'] == true;
    _baseUrl = (_store['baseUrl'] ?? 'http://10.0.2.2:8000/api').toString();
    _token = _store['token']?.toString();
    if (_store['user'] is Map) {
      _user = Map<String, dynamic>.from(_store['user'] as Map);
    }
    if (_store['offlineDirectory'] is List) {
      _offlineDirectory = List<dynamic>.from(_store['offlineDirectory'] as List);
    }
    _directorySyncedAt = _store['directorySyncedAt']?.toString();

    api.baseUrl = _baseUrl;
    api.token = _token;

    if (isLoggedIn) {
      _connectWebSocket();
      unawaited(refreshMe());
      unawaited(syncOfflineDirectory());
    }

    _initialized = true;
    notifyListeners();
  }

  Future<void> toggleLang() async {
    _lang = _lang == 'my' ? 'en' : 'my';
    _store['lang'] = _lang;
    await _persist();
    notifyListeners();
  }

  Future<void> setLang(String code) async {
    if (_lang == code) return;
    _lang = code;
    _store['lang'] = _lang;
    await _persist();
    notifyListeners();
  }

  Future<void> setDarkMode(bool value) async {
    _darkMode = value;
    _store['darkMode'] = value;
    await _persist();
    notifyListeners();
  }

  Future<void> setBaseUrl(String url) async {
    var clean = url.trim();
    if (clean.endsWith('/')) clean = clean.substring(0, clean.length - 1);
    if (!clean.endsWith('/api')) clean = '$clean/api';
    _baseUrl = clean;
    api.baseUrl = _baseUrl;
    _store['baseUrl'] = _baseUrl;
    await _persist();
    if (isLoggedIn) _connectWebSocket();
    notifyListeners();
  }

  Future<void> setSession(String token, Map<String, dynamic> user) async {
    _token = token;
    _user = user;
    api.token = token;
    _store['token'] = token;
    _store['user'] = user;
    await _persist();
    _connectWebSocket();
    unawaited(syncOfflineDirectory());
    notifyListeners();
  }

  Future<void> refreshMe() async {
    if (!isLoggedIn) return;
    try {
      final data = await api.get('/auth/me') as Map<String, dynamic>;
      _user = data;
      _isOffline = false;
      _store['user'] = data;
      await _persist();
      notifyListeners();
    } on ApiException catch (e) {
      if (e.isNetworkError) {
        _isOffline = true;
        notifyListeners();
      } else if (e.statusCode == 401) {
        await logout();
      }
    }
  }

  Future<void> syncOfflineDirectory() async {
    if (!isLoggedIn) return;
    try {
      final data = await api.get('/customer/driver-directory');
      if (data is List) {
        _offlineDirectory = data;
        _directorySyncedAt = DateTime.now().toIso8601String();
        _isOffline = false;
        _store['offlineDirectory'] = data;
        _store['directorySyncedAt'] = _directorySyncedAt;
        await _persist();
        notifyListeners();
      }
    } on ApiException catch (e) {
      if (e.isNetworkError) {
        _isOffline = true;
        notifyListeners();
      }
    }
  }

  void _connectWebSocket() {
    _wsReconnectTimer?.cancel();
    try {
      _ws?.sink.close();
    } catch (_) {}
    if (_token == null || _token!.isEmpty) return;

    try {
      final uri = Uri.parse('${api.wsBaseUrl}/api/ws?token=$_token');
      _ws = WebSocketChannel.connect(uri);
      _ws!.stream.listen(
        (raw) {
          try {
            final msg = jsonDecode(raw.toString()) as Map<String, dynamic>;
            _lastWsEvent = msg;
            _isOffline = false;
            final evType = (msg['event'] ?? msg['type'] ?? '').toString();
            if (evType.isNotEmpty && evType != 'pong') {
              _wsToastMessage = (msg['message'] ?? evType).toString();
            }
            notifyListeners();
          } catch (_) {}
        },
        onError: (_) => _scheduleReconnect(),
        onDone: () => _scheduleReconnect(),
      );
    } catch (_) {
      _scheduleReconnect();
    }
  }

  void _scheduleReconnect() {
    if (!isLoggedIn) return;
    _wsReconnectTimer?.cancel();
    _wsReconnectTimer = Timer(const Duration(seconds: 6), () {
      if (isLoggedIn) _connectWebSocket();
    });
  }

  Future<void> logout() async {
    _wsReconnectTimer?.cancel();
    try {
      await _ws?.sink.close();
    } catch (_) {}
    _ws = null;
    _token = null;
    _user = null;
    api.token = null;
    _store.remove('token');
    _store.remove('user');
    await _persist();
    notifyListeners();
  }
}
