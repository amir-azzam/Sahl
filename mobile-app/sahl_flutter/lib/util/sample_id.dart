import 'dart:typed_data';
import 'dart:ui' as ui;

/// A made-up ID picture for test builds, because an emulator has no photos.
Future<Uint8List> drawSampleId({bool isBack = false}) async {
  const width = 1012.0, height = 638.0;
  final recorder = ui.PictureRecorder();
  final canvas = ui.Canvas(recorder);
  canvas.drawRect(const ui.Rect.fromLTWH(0, 0, width, height), ui.Paint()..color = const ui.Color(0xFFEFEDE7));

  void write(String text, double x, double y, double size) {
    final builder = ui.ParagraphBuilder(ui.ParagraphStyle())
      ..pushStyle(ui.TextStyle(
        color: const ui.Color(0xFF1A1A1D),
        fontSize: size,
        fontFamily: 'Plus Jakarta Sans',
        fontWeight: ui.FontWeight.w600,
        fontVariations: const [ui.FontVariation('wght', 600)],
      ))
      ..addText(text);
    final paragraph = builder.build()..layout(const ui.ParagraphConstraints(width: width - 112));
    canvas.drawParagraph(paragraph, ui.Offset(x, y));
    paragraph.dispose();
  }

  write('SAMPLE', 56, 60, 130);
  write('Not a real ID', 56, 230, 90);
  write(isBack ? 'Back side' : 'Front side', 56, 400, 40);
  write('0 000000 00 00000', 56, 500, 44);

  final picture = recorder.endRecording();
  final image = await picture.toImage(width.toInt(), height.toInt());
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  picture.dispose();
  image.dispose();
  return bytes!.buffer.asUint8List();
}
