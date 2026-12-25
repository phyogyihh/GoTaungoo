import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final bool isNetworkError;

  ApiException(this.message, {this.statusCode, this.isNetworkError = false});

  @override
  String toString() => message;
}

class ApiClient {
  String baseUrl;
  String? token;

  ApiClient({required this.baseUrl, this.token});

  String get origin => baseUrl.replaceAll(RegExp(r'/api/?$'), '');

  String get wsBaseUrl {
    final clean = origin;
    if (clean.startsWith('https://')) {
      return clean.replaceFirst('https://', 'wss://');
    }
    return clean.replaceFirst('http://', 'ws://');
  }

  Map<String, String> _headers({bool json = true}) {
    final h = <String, String>{};
    if (json) h['Content-Type'] = 'application/json';
    if (token != null && token!.isNotEmpty) {
      h['Authorization'] = 'Bearer $token';
    }
    return h;
  }

  Uri _uri(String path, [Map<String, dynamic>? params]) {
    final normalized = path.startsWith('/') ? path : '/$path';
    final raw = '$baseUrl$normalized';
    final uri = Uri.parse(raw);
    if (params == null || params.isEmpty) return uri;
    final qp = <String, String>{};
    params.forEach((k, v) {
      if (v != null) qp[k] = v.toString();
    });
    return uri.replace(queryParameters: qp);
  }

  dynamic _handleResponse(http.Response res) {
    dynamic body;
    if (res.body.isNotEmpty) {
      try {
        body = jsonDecode(res.body);
      } catch (_) {
        body = res.body;
      }
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return body;
    }
    String msg = 'Request failed (${res.statusCode})';
    if (body is Map && body['detail'] != null) {
      final d = body['detail'];
      if (d is String) {
        msg = d;
      } else if (d is List && d.isNotEmpty && d.first is Map) {
        msg = d.first['msg']?.toString() ?? msg;
      }
    }
    throw ApiException(msg, statusCode: res.statusCode);
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? params}) async {
    try {
      final res = await http
          .get(_uri(path, params), headers: _headers())
          .timeout(const Duration(seconds: 12));
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server. Check Wi-Fi or Offline Call list.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Network error: $e', isNetworkError: true);
    }
  }

  Future<dynamic> post(String path, {Map<String, dynamic>? body}) async {
    try {
      final res = await http
          .post(_uri(path), headers: _headers(), body: body != null ? jsonEncode(body) : null)
          .timeout(const Duration(seconds: 15));
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Network error: $e', isNetworkError: true);
    }
  }

  Future<dynamic> put(String path, {Map<String, dynamic>? body}) async {
    try {
      final res = await http
          .put(_uri(path), headers: _headers(), body: body != null ? jsonEncode(body) : null)
          .timeout(const Duration(seconds: 15));
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Network error: $e', isNetworkError: true);
    }
  }

  Future<dynamic> patch(String path, {Map<String, dynamic>? body}) async {
    try {
      final res = await http
          .patch(_uri(path), headers: _headers(), body: body != null ? jsonEncode(body) : null)
          .timeout(const Duration(seconds: 15));
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Network error: $e', isNetworkError: true);
    }
  }

  Future<dynamic> delete(String path) async {
    try {
      final res = await http
          .delete(_uri(path), headers: _headers())
          .timeout(const Duration(seconds: 12));
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Network error: $e', isNetworkError: true);
    }
  }

  Future<dynamic> postMultipart(
    String path, {
    required Map<String, String> fields,
    Map<String, File?> files = const {},
  }) async {
    try {
      final req = http.MultipartRequest('POST', _uri(path));
      if (token != null && token!.isNotEmpty) {
        req.headers['Authorization'] = 'Bearer $token';
      }
      req.fields.addAll(fields);
      for (final entry in files.entries) {
        final file = entry.value;
        if (file != null && await file.exists()) {
          req.files.add(await http.MultipartFile.fromPath(entry.key, file.path));
        }
      }
      final streamed = await req.send().timeout(const Duration(seconds: 30));
      final res = await http.Response.fromStream(streamed);
      return _handleResponse(res);
    } on SocketException {
      throw ApiException('Cannot connect to GoTaungoo server.', isNetworkError: true);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Upload error: $e', isNetworkError: true);
    }
  }
}
