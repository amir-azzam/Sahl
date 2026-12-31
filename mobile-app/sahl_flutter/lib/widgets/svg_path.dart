import 'package:material_ui/material_ui.dart';

final _token = RegExp(r'[MmLlHhVvQqCcAaZz]|-?(?:\d+\.?\d*|\.\d+)');

/// Reads the SVG path commands that the icons and the wordmark use.
Path parseSvgPath(String data) {
  final tokens = _token.allMatches(data).map((m) => m[0]!).toList();
  final path = Path();
  var i = 0;
  var command = '';
  var at = Offset.zero;
  var start = Offset.zero;
  double number() => double.parse(tokens[i++]);

  while (i < tokens.length) {
    if (RegExp(r'[A-Za-z]').hasMatch(tokens[i])) command = tokens[i++];
    final base = command == command.toLowerCase() ? at : Offset.zero;
    Offset point() {
      final x = number();
      return Offset(x, number()) + base;
    }

    switch (command.toUpperCase()) {
      case 'M':
        at = start = point();
        path.moveTo(at.dx, at.dy);
        // more pairs after a move are lines
        command = command == 'm' ? 'l' : 'L';
      case 'L':
        at = point();
        path.lineTo(at.dx, at.dy);
      case 'H':
        at = Offset(number() + base.dx, at.dy);
        path.lineTo(at.dx, at.dy);
      case 'V':
        at = Offset(at.dx, number() + base.dy);
        path.lineTo(at.dx, at.dy);
      case 'Q':
        final control = point();
        at = point();
        path.quadraticBezierTo(control.dx, control.dy, at.dx, at.dy);
      case 'C':
        final first = point();
        final second = point();
        at = point();
        path.cubicTo(first.dx, first.dy, second.dx, second.dy, at.dx, at.dy);
      case 'A':
        final radius = Radius.elliptical(number(), number());
        final rotation = number();
        final isLarge = number() != 0;
        final isClockwise = number() != 0;
        at = point();
        path.arcToPoint(at,
            radius: radius, rotation: rotation, largeArc: isLarge, clockwise: isClockwise);
      case 'Z':
        path.close();
        at = start;
    }
  }
  return path;
}
