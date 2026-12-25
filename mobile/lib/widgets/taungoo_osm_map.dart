import 'dart:math' as math;
import 'package:flutter/material.dart';

class MapMarkerData {
  final double lat;
  final double lng;
  final String label;
  final Color color;
  final IconData icon;

  const MapMarkerData({
    required this.lat,
    required this.lng,
    required this.label,
    required this.color,
    required this.icon,
  });
}

/// Interactive OpenStreetMap tile map centered on Taungoo (zero external plugin deps).
class TaungooOsmMap extends StatefulWidget {
  final double centerLat;
  final double centerLng;
  final double? pickupLat;
  final double? pickupLng;
  final double? destLat;
  final double? destLng;
  final List<MapMarkerData> drivers;
  final void Function(double lat, double lng)? onTapMap;
  final double height;
  final String? pinModeLabel;

  const TaungooOsmMap({
    super.key,
    this.centerLat = 18.9431,
    this.centerLng = 96.4342,
    this.pickupLat,
    this.pickupLng,
    this.destLat,
    this.destLng,
    this.drivers = const [],
    this.onTapMap,
    this.height = 250,
    this.pinModeLabel,
  });

  @override
  State<TaungooOsmMap> createState() => _TaungooOsmMapState();
}

class _TaungooOsmMapState extends State<TaungooOsmMap> {
  static const double _tileSize = 256.0;
  int _zoom = 14;
  late double _lat;
  late double _lng;

  @override
  void initState() {
    super.initState();
    _lat = widget.pickupLat ?? widget.centerLat;
    _lng = widget.pickupLng ?? widget.centerLng;
  }

  @override
  void didUpdateWidget(covariant TaungooOsmMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.pickupLat != widget.pickupLat || oldWidget.pickupLng != widget.pickupLng) {
      if (widget.pickupLat != null && widget.pickupLng != null) {
        _lat = widget.pickupLat!;
        _lng = widget.pickupLng!;
      }
    }
  }

  double _lngToWorldX(double lng, int z) => ((lng + 180.0) / 360.0) * _tileSize * (1 << z);

  double _latToWorldY(double lat, int z) {
    final rad = lat * math.pi / 180.0;
    final n = math.log(math.tan(rad) + 1.0 / math.cos(rad));
    return (1.0 - n / math.pi) / 2.0 * _tileSize * (1 << z);
  }

  double _worldXToLng(double wx, int z) => (wx / (_tileSize * (1 << z))) * 360.0 - 180.0;

  double _worldYToLat(double wy, int z) {
    final n = math.pi - 2.0 * math.pi * wy / (_tileSize * (1 << z));
    return 180.0 / math.pi * math.atan(0.5 * (math.exp(n) - math.exp(-n)));
  }

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(22),
      child: Container(
        height: widget.height,
        decoration: BoxDecoration(
          color: const Color(0xFFE6F4EE),
          border: Border.all(color: const Color(0xFFCBD5E1)),
          borderRadius: BorderRadius.circular(22),
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final w = constraints.maxWidth;
            final h = constraints.maxHeight;
            final cx = _lngToWorldX(_lng, _zoom);
            final cy = _latToWorldY(_lat, _zoom);
            final topLeftX = cx - w / 2;
            final topLeftY = cy - h / 2;

            final minTileX = (topLeftX / _tileSize).floor();
            final maxTileX = ((topLeftX + w) / _tileSize).floor();
            final minTileY = (topLeftY / _tileSize).floor();
            final maxTileY = ((topLeftY + h) / _tileSize).floor();
            final maxTiles = 1 << _zoom;

            Offset latLngToScreen(double lat, double lng) {
              return Offset(
                _lngToWorldX(lng, _zoom) - topLeftX,
                _latToWorldY(lat, _zoom) - topLeftY,
              );
            }

            final tiles = <Widget>[];
            for (int tx = minTileX; tx <= maxTileX; tx++) {
              for (int ty = minTileY; ty <= maxTileY; ty++) {
                if (ty < 0 || ty >= maxTiles) continue;
                final wrappedX = ((tx % maxTiles) + maxTiles) % maxTiles;
                final left = tx * _tileSize - topLeftX;
                final top = ty * _tileSize - topLeftY;
                tiles.add(
                  Positioned(
                    left: left,
                    top: top,
                    width: _tileSize,
                    height: _tileSize,
                    child: Image.network(
                      'https://tile.openstreetmap.org/$_zoom/$wrappedX/$ty.png',
                      headers: const {'User-Agent': 'GoTaungooAndroid/1.0'},
                      fit: BoxFit.cover,
                      errorBuilder: (_, __, ___) => Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFFEBF5F0),
                          border: Border.all(color: const Color(0xFFD1E7DD), width: 0.5),
                        ),
                      ),
                    ),
                  ),
                );
              }
            }

            Offset? pickupPt;
            Offset? destPt;
            if (widget.pickupLat != null && widget.pickupLng != null) {
              pickupPt = latLngToScreen(widget.pickupLat!, widget.pickupLng!);
            }
            if (widget.destLat != null && widget.destLng != null) {
              destPt = latLngToScreen(widget.destLat!, widget.destLng!);
            }

            return GestureDetector(
              onPanUpdate: (details) {
                setState(() {
                  final newCx = cx - details.delta.dx;
                  final newCy = cy - details.delta.dy;
                  _lng = _worldXToLng(newCx, _zoom);
                  _lat = _worldYToLat(newCy, _zoom).clamp(-80.0, 80.0);
                });
              },
              onTapUp: (details) {
                if (widget.onTapMap == null) return;
                final tappedWx = topLeftX + details.localPosition.dx;
                final tappedWy = topLeftY + details.localPosition.dy;
                final lat = double.parse(_worldYToLat(tappedWy, _zoom).toStringAsFixed(5));
                final lng = double.parse(_worldXToLng(tappedWx, _zoom).toStringAsFixed(5));
                widget.onTapMap!(lat, lng);
              },
              child: Stack(
                children: [
                  ...tiles,
                  if (pickupPt != null && destPt != null)
                    Positioned.fill(
                      child: CustomPaint(
                        painter: _RouteLinePainter(pickupPt, destPt),
                      ),
                    ),
                  // Driver markers
                  ...widget.drivers.map((d) {
                    final pt = latLngToScreen(d.lat, d.lng);
                    return Positioned(
                      left: pt.dx - 14,
                      top: pt.dy - 14,
                      child: Container(
                        width: 28,
                        height: 28,
                        decoration: BoxDecoration(
                          color: d.color,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2),
                          boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4)],
                        ),
                        child: Icon(d.icon, color: Colors.white, size: 15),
                      ),
                    );
                  }),
                  // Pickup Pin
                  if (pickupPt != null)
                    Positioned(
                      left: pickupPt.dx - 16,
                      top: pickupPt.dy - 32,
                      child: _pinWidget(const Color(0xFF059669), Icons.my_location),
                    ),
                  // Destination Pin
                  if (destPt != null)
                    Positioned(
                      left: destPt.dx - 16,
                      top: destPt.dy - 32,
                      child: _pinWidget(const Color(0xFFE11D48), Icons.flag_rounded),
                    ),
                  // Top-left label badge
                  if (widget.pinModeLabel != null)
                    Positioned(
                      top: 10,
                      left: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.94),
                          borderRadius: BorderRadius.circular(999),
                          boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 6)],
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.touch_app, size: 14, color: Color(0xFF059669)),
                            const SizedBox(width: 5),
                            Text(
                              widget.pinModeLabel!,
                              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                            ),
                          ],
                        ),
                      ),
                    ),
                  // Right-side Zoom & Recenter controls
                  Positioned(
                    right: 10,
                    bottom: 10,
                    child: Column(
                      children: [
                        _mapBtn(Icons.add, () {
                          if (_zoom < 17) setState(() => _zoom++);
                        }),
                        const SizedBox(height: 6),
                        _mapBtn(Icons.remove, () {
                          if (_zoom > 12) setState(() => _zoom--);
                        }),
                        const SizedBox(height: 6),
                        _mapBtn(Icons.my_location, () {
                          setState(() {
                            _lat = widget.pickupLat ?? widget.centerLat;
                            _lng = widget.pickupLng ?? widget.centerLng;
                            _zoom = 14;
                          });
                        }),
                      ],
                    ),
                  ),
                  // OSM attribution
                  Positioned(
                    left: 8,
                    bottom: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.8),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text('© OpenStreetMap · Taungoo', style: TextStyle(fontSize: 9, color: Colors.black54)),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _pinWidget(Color color, IconData icon) {
    return Container(
      width: 32,
      height: 32,
      decoration: BoxDecoration(
        color: color,
        shape: BoxShape.circle,
        border: Border.all(color: Colors.white, width: 2.5),
        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 3))],
      ),
      child: Icon(icon, color: Colors.white, size: 16),
    );
  }

  Widget _mapBtn(IconData icon, VoidCallback onTap) {
    return Material(
      color: Colors.white,
      elevation: 2,
      shape: const CircleBorder(),
      child: InkWell(
        onTap: onTap,
        customBorder: const CircleBorder(),
        child: SizedBox(
          width: 34,
          height: 34,
          child: Icon(icon, size: 18, color: const Color(0xFF0F172A)),
        ),
      ),
    );
  }
}

class _RouteLinePainter extends CustomPainter {
  final Offset p1;
  final Offset p2;
  _RouteLinePainter(this.p1, this.p2);

  @override
  void paint(Canvas canvas, Size size) {
    final glow = Paint()
      ..color = const Color(0xFF10B981).withValues(alpha: 0.32)
      ..strokeWidth = 7
      ..strokeCap = StrokeCap.round;
    final line = Paint()
      ..color = const Color(0xFF059669)
      ..strokeWidth = 3.2
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(p1, p2, glow);
    canvas.drawLine(p1, p2, line);
  }

  @override
  bool shouldRepaint(covariant _RouteLinePainter oldDelegate) =>
      oldDelegate.p1 != p1 || oldDelegate.p2 != p2;
}
