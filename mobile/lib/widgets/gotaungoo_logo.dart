import 'package:flutter/material.dart';

class GoTaungooLogo extends StatelessWidget {
  final double size;
  final bool showShadow;

  const GoTaungooLogo({super.key, this.size = 64, this.showShadow = true});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF10B981), Color(0xFF047857)],
        ),
        borderRadius: BorderRadius.circular(size * 0.30),
        boxShadow: showShadow
            ? [
                BoxShadow(
                  color: const Color(0xFF059669).withValues(alpha: 0.25),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ]
            : null,
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Icon(
            Icons.location_on_rounded,
            color: Colors.white.withValues(alpha: 0.96),
            size: size * 0.62,
          ),
          Positioned(
            top: size * 0.29,
            child: Icon(
              Icons.directions_car_rounded,
              color: const Color(0xFF047857),
              size: size * 0.25,
            ),
          ),
        ],
      ),
    );
  }
}
