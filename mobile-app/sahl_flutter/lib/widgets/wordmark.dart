import 'package:material_ui/material_ui.dart';

import '../theme/colors.dart';
import 'svg_path.dart';

/// "Sahl" in the outlines of Plus Jakarta Sans 600. No symbol stands beside it.
const _word =
    'M338 12Q268 12 208 -14Q148 -40 106 -87Q64 -133 44 -192L144 -234Q170 -166 223 -129Q275 -92 343 -92Q383 -92 413 -104Q442 -117 459 -140Q476 -162 476 -193Q476 -234 452 -258Q430 -282 384 -296L244 -340Q160 -366 117 -419Q73 -473 73 -545Q73 -608 104 -655Q134 -703 189 -730Q244 -757 314 -757Q380 -757 436 -733Q491 -710 530 -668Q570 -628 588 -574L490 -531Q468 -590 421 -622Q375 -654 314 -654Q277 -654 249 -641Q220 -628 205 -605Q190 -582 190 -551Q190 -515 212 -487Q236 -459 282 -444L413 -404Q502 -376 547 -326Q592 -276 592 -201Q592 -138 559 -90Q527 -42 470 -15Q413 12 338 12ZM835 12Q780 12 738 -7Q697 -26 674 -61Q651 -96 651 -142Q651 -186 670 -222Q690 -256 731 -280Q772 -304 834 -314L1022 -346V-256L856 -228Q811 -220 790 -199Q768 -178 768 -146Q768 -116 792 -96Q816 -77 852 -77Q898 -77 933 -97Q968 -116 987 -150Q1006 -184 1006 -225V-364Q1006 -404 976 -429Q946 -454 898 -454Q853 -454 819 -431Q786 -408 770 -370L676 -418Q691 -458 725 -488Q758 -518 804 -536Q850 -553 901 -553Q965 -553 1014 -529Q1064 -505 1091 -462Q1118 -420 1118 -364V0H1011V-98L1034 -95Q1014 -62 985 -38Q956 -14 918 -1Q880 12 835 12ZM1221 0V-757H1334V-435L1316 -449Q1336 -500 1380 -526Q1424 -553 1482 -553Q1542 -553 1588 -527Q1634 -501 1660 -455Q1686 -409 1686 -350V0H1574V-319Q1574 -360 1558 -388Q1543 -416 1516 -432Q1489 -448 1454 -448Q1420 -448 1392 -432Q1364 -416 1349 -388Q1334 -359 1334 -319V0ZM1777 0V-757H1890V0Z';

class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.height = 24, this.color});

  final double height;
  final Color? color;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Sahl',
        image: true,
        child: CustomPaint(
          // the box of the outlines is 1854 by 785
          size: Size(height * 1854 / 785, height),
          painter: _WordPainter(color ?? SahlColors.of(context).ink),
        ),
      );
}

class _WordPainter extends CustomPainter {
  _WordPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas
      ..scale(size.height / 785)
      ..translate(-40, 765)
      ..drawPath(parseSvgPath(_word), Paint()..color = color);
  }

  @override
  bool shouldRepaint(_WordPainter old) => old.color != color;
}
