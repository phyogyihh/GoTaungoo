import 'package:flutter/services.dart';

class GpsPosition {
  final double lat;
  final double lng;
  const GpsPosition(this.lat, this.lng);
}

class LocationService {
  static const _channel = MethodChannel('com.gotaungoo/location');

  static Future<GpsPosition?> getCurrentLocation() async {
    try {
      final res = await _channel.invokeMethod<dynamic>('getCurrentLocation');
      if (res is Map) {
        final lat = double.tryParse(res['lat'].toString());
        final lng = double.tryParse(res['lng'].toString());
        if (lat != null && lng != null) {
          return GpsPosition(
            double.parse(lat.toStringAsFixed(5)),
            double.parse(lng.toStringAsFixed(5)),
          );
        }
      }
    } catch (_) {}
    return null;
  }
}
