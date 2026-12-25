import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';

class Landmark {
  final String name;
  final double lat;
  final double lng;

  const Landmark(this.name, this.lat, this.lng);
}

const List<Landmark> taungooLandmarks = [
  Landmark('Taungoo Clock Tower (Myoma)', 18.9431, 96.4342),
  Landmark('Myoma Market (Taungoo)', 18.9408, 96.4355),
  Landmark('Taungoo General Hospital', 18.9385, 96.4290),
  Landmark('Taungoo Railway Station', 18.9452, 96.4418),
  Landmark('Taungoo Highway Bus Station', 18.9520, 96.4255),
  Landmark('Shwesandaw Pagoda', 18.9355, 96.4368),
  Landmark('Kandawgyi Lake (Taungoo)', 18.9480, 96.4295),
];

const Map<String, String> vehicleIcons = {
  'taxi': '🚕',
  'motorcycle': '🏍️',
  'three_wheeler': '🛺',
};

String formatMMK(dynamic amount) {
  if (amount == null) return '0 MMK';
  final num? parsed = amount is num ? amount : num.tryParse(amount.toString());
  if (parsed == null) return '0 MMK';
  final f = NumberFormat('#,##0');
  return '${f.format(parsed.round())} MMK';
}

String formatDateTime(String? iso) {
  if (iso == null || iso.isEmpty) return '-';
  try {
    final dt = DateTime.parse(iso).toLocal();
    return DateFormat('MMM d, hh:mm a').format(dt);
  } catch (_) {
    return iso;
  }
}

Future<String> reverseGeocode(double lat, double lng, String fallback) async {
  try {
    final uri = Uri.parse(
      'https://nominatim.openstreetmap.org/reverse?format=json&lat=$lat&lon=$lng&zoom=18&addressdetails=1',
    );
    final res = await http
        .get(uri, headers: {'User-Agent': 'GoTaungooMobile/1.0'})
        .timeout(const Duration(seconds: 5));
    if (res.statusCode == 200) {
      final data = jsonDecode(res.body) as Map<String, dynamic>;
      final name = (data['name'] ?? '').toString().trim();
      final display = (data['display_name'] ?? '').toString().trim();
      if (name.isNotEmpty) return name;
      if (display.isNotEmpty) {
        final parts = display.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
        return parts.take(2).join(', ');
      }
    }
  } catch (_) {
    // ignore offline / timeout
  }
  return '$fallback (${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)})';
}
