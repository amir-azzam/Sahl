import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import 'wordmark.dart';

const _statusNames = {'active': 'Active', 'frozen': 'Frozen', 'expired': 'Expired', 'ended': 'Ended'};

/// The 24-hour card: brushed dark metal, a champagne rim and a 12-petal seal.
class CardFace extends StatelessWidget {
  const CardFace({super.key, required this.card, this.secrets});

  final VirtualCard card;
  final CardSecrets? secrets;

  @override
  Widget build(BuildContext context) {
    final number = secrets == null
        ? '•••• •••• •••• ${card.last4}'
        : secrets!.number.replaceAllMapped(RegExp(r'.{4}(?=.)'), (m) => '${m[0]} ');
    return AspectRatio(
      aspectRatio: 1.586,
      // the card is a picture of an object, so its text does not grow with the system text size
      child: MediaQuery.withNoTextScaling(
        child: LayoutBuilder(builder: (context, box) {
          final unit = box.maxWidth / 100;
          final small = sans(max(13, unit * 3.7), max(18, unit * 5.2), 500, SahlColors.onCard);
          final digits = mono(max(13, unit * 3.7), max(18, unit * 5.2), 500, SahlColors.onCard);
          return Opacity(
            opacity: card.status == 'active' ? 1 : 0.7,
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(unit * 5.4),
                boxShadow: const [
                  BoxShadow(color: Color(0x40111113), blurRadius: 28, offset: Offset(0, 14), spreadRadius: -10),
                ],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(unit * 5.4),
                child: CustomPaint(
                  painter: _Metal(),
                  child: Padding(
                    padding: EdgeInsets.all(unit * 6.4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Wordmark(height: unit * 7.4, color: SahlColors.onCard),
                            Text(_statusNames[card.status] ?? card.status, style: small),
                          ],
                        ),
                        const Spacer(),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(number, style: mono(unit * 5.9, unit * 7.6, 500, SahlColors.onCard)),
                        ),
                        SizedBox(height: unit * 4),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Expires ${card.expiry}', style: digits),
                            Text('CVV ${secrets?.cvv ?? '•••'}', style: digits),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
}

class _Metal extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(
        rect,
        Paint()
          ..shader = const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [SahlColors.card, SahlColors.cardEnd],
          ).createShader(rect));
    // brushed obsidian: fine horizontal grain under two soft bands of light
    final random = Random(8);
    for (var y = 0.5; y < size.height; y += 1.5) {
      canvas.drawLine(
          Offset(0, y),
          Offset(size.width, y),
          Paint()
            ..strokeWidth = 0.8
            ..color = Colors.white.withValues(alpha: random.nextDouble() * 0.06));
    }
    canvas.drawRect(
        rect,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [for (final alpha in const [0.0, 0.07, 0.0, 0.035, 0.0]) Colors.white.withValues(alpha: alpha)],
            stops: const [0, 0.24, 0.5, 0.82, 1],
          ).createShader(rect));

    final unit = size.width / 350;
    canvas.save();
    canvas.translate(294 * unit, 93 * unit);
    canvas.scale(unit * 1.24);
    final gold = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.5
      // quiet, so the number over it stays sharp
      ..color = SahlColors.engraving.withValues(alpha: 0.2);
    for (var petal = 0; petal < 12; petal++) {
      canvas.save();
      canvas.rotate(petal * pi / 6);
      for (final (length, width) in const [(100.0, 33.0), (92.0, 25.0), (82.0, 17.0), (70.0, 9.0)]) {
        canvas.drawOval(Rect.fromCenter(center: Offset(0, -length / 2), width: width * 2, height: length), gold);
      }
      canvas.restore();
    }
    canvas
      ..drawCircle(Offset.zero, 100, gold)
      ..drawCircle(Offset.zero, 16, gold)
      ..restore();

    canvas.drawRRect(
        RRect.fromRectAndRadius(rect.deflate(0.6), Radius.circular(size.width * 0.054)),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2
          ..shader = const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFFF0D9A4), Color(0xFF9C7B3C), Color(0xFF5A4A2B), Color(0xFFC9A65F), Color(0xFFEBD29A)],
          ).createShader(rect));
  }

  @override
  bool shouldRepaint(_Metal old) => false;
}

/// 24 parts: the past hours, the one that is running now, and the rest.
class HourBar extends StatelessWidget {
  const HourBar({super.key, required this.left});

  final Duration left;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final passed = (const Duration(hours: 24) - left).inSeconds ~/ 3600;
    final current = left <= Duration.zero ? 24 : passed.clamp(0, 23);
    return ExcludeSemantics(
      child: Row(
        children: [
          for (var i = 0; i < 24; i++)
            Expanded(
              child: Container(
                key: ValueKey(i < current ? 'past-$i' : i == current ? 'now-$i' : 'left-$i'),
                height: 8,
                margin: const EdgeInsets.symmetric(horizontal: 1.5),
                decoration: BoxDecoration(
                  color: i < current ? c.ink.withValues(alpha: 0.14) : i == current ? c.accent : c.ink,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
