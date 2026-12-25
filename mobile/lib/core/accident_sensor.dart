import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class AccidentEvent {
  final double gForce;
  final double tiltDeg;
  const AccidentEvent(this.gForce, this.tiltDeg);
}

class AccidentSensorService {
  static const _channel = EventChannel('com.gotaungoo/accident_sensor');

  static Stream<AccidentEvent> get stream => _channel.receiveBroadcastStream().map((raw) {
        if (raw is Map) {
          final g = double.tryParse(raw['g_force'].toString()) ?? 3.0;
          final t = double.tryParse(raw['tilt_deg'].toString()) ?? 0.0;
          return AccidentEvent(g, t);
        }
        return const AccidentEvent(3.0, 0.0);
      });
}

Future<void> showAccidentCountdownDialog({
  required BuildContext context,
  required double gForce,
  required double tiltDeg,
  required Future<void> Function() onSendSos,
}) async {
  int secondsLeft = 30;
  Timer? timer;
  bool sent = false;
  const controlChannel = MethodChannel('com.gotaungoo/location');

  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) {
      return StatefulBuilder(
        builder: (ctx, setModalState) {
          timer ??= Timer.periodic(const Duration(seconds: 1), (t) async {
            if (secondsLeft <= 1) {
              t.cancel();
              if (!sent) {
                sent = true;
                if (ctx.mounted) Navigator.of(ctx).pop();
                await onSendSos();
              }
            } else {
              final nextSec = secondsLeft - 1;
              if (nextSec % 3 == 0) {
                try {
                  controlChannel.invokeMethod('vibrateAlert');
                } catch (_) {}
              }
              if (ctx.mounted) {
                setModalState(() => secondsLeft = nextSec);
              }
            }
          });

          return AlertDialog(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
            backgroundColor: const Color(0xFFFEF2F2),
            title: const Row(
              children: [
                Icon(Icons.warning_amber_rounded, color: Color(0xFFDC2626), size: 30),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Possible Accident Detected!',
                    style: TextStyle(color: Color(0xFF991B1B), fontWeight: FontWeight.w900, fontSize: 17),
                  ),
                ),
              ],
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Phone sensor detected sudden impact (${gForce.toStringAsFixed(1)}G).',
                  style: const TextStyle(color: Color(0xFF7F1D1D), fontSize: 13),
                ),
                const SizedBox(height: 12),
                Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFDC2626),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      'Sending SOS in ${secondsLeft}s',
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 18),
                    ),
                  ),
                ),
              ],
            ),
            actions: [
              OutlinedButton(
                onPressed: () {
                  timer?.cancel();
                  sent = true;
                  Navigator.of(ctx).pop();
                },
                style: OutlinedButton.styleFrom(shape: const StadiumBorder()),
                child: const Text("I'm OK (Cancel)"),
              ),
              FilledButton(
                onPressed: () async {
                  timer?.cancel();
                  if (!sent) {
                    sent = true;
                    Navigator.of(ctx).pop();
                    await onSendSos();
                  }
                },
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFFDC2626),
                  shape: const StadiumBorder(),
                ),
                child: const Text('🚨 Send SOS Now'),
              ),
            ],
          );
        },
      );
    },
  );
  timer?.cancel();
}
