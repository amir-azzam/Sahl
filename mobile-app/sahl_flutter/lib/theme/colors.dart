import 'package:material_ui/material_ui.dart';

/// The Ink & Champagne tokens. [accent] marks only what is happening now.
@immutable
class SahlColors extends ThemeExtension<SahlColors> {
  const SahlColors({
    required this.page,
    required this.surface,
    required this.raised,
    required this.line,
    required this.edge,
    required this.ink,
    required this.secondary,
    required this.muted,
    required this.locked,
    required this.accent,
    required this.fill,
    required this.hover,
    required this.onFill,
    required this.soft,
    required this.credit,
    required this.warning,
    required this.warningLine,
    required this.onWarning,
    required this.error,
    required this.shade,
    required this.slot,
    required this.rosette,
    required this.open,
    required this.idle,
    required this.idleLine,
    required this.onIdle,
  });

  final Color page, surface, raised, line, edge, ink, secondary, muted, locked, accent;
  final Color fill, hover, onFill, soft, credit, warning, warningLine, onWarning, error;
  final Color shade, slot, rosette, open, idle, idleLine, onIdle;

  // the same in both themes
  static const card = Color(0xFF1C1C20);
  static const cardEnd = Color(0xFF121215);
  static const onCard = Color(0xFFF5F5F3);
  static const engraving = Color(0xFFD6B46E);
  static const danger = Color(0xFFB93829);
  static const dangerHover = Color(0xFFA53022);
  static const paper = Color(0xFFFCFCFA);
  static const onPaper = Color(0xFF111113);

  static const light = SahlColors(
    page: Color(0xFFF8F8F6),
    surface: Color(0xFFFFFFFF),
    raised: Color(0xFFF0F0EC),
    line: Color(0x14111113),
    edge: Color(0xFF8E8E96),
    ink: Color(0xFF111113),
    secondary: Color(0xFF52525A),
    muted: Color(0xFF6B6B74),
    locked: Color(0xFF6F6F78),
    accent: Color(0xFF9A742B),
    fill: Color(0xFF111113),
    hover: Color(0xFF2C2C31),
    onFill: Color(0xFFFFFFFF),
    soft: Color(0xFFF0F0EC),
    credit: Color(0xFF1D6F42),
    warning: Color(0xFFFBF8F5),
    warningLine: Color(0x389A5B0C),
    onWarning: Color(0xFF9A5B0C),
    error: Color(0xFFC23B2B),
    shade: Color(0x700D0D0F),
    slot: Color(0xFF1C1C20),
    rosette: Color(0x1F9A742B),
    open: Color(0xFFE6E6E1),
    idle: Color(0xFFF8F8F6),
    idleLine: Color(0x14111113),
    onIdle: Color(0xFF6F6F78),
  );

  static const dark = SahlColors(
    page: Color(0xFF0D0D0F),
    surface: Color(0xFF151518),
    raised: Color(0xFF1F1F24),
    line: Color(0x14FFFFFF),
    edge: Color(0xFF7C7C87),
    ink: Color(0xFFF5F5F3),
    secondary: Color(0xFFB4B4BD),
    muted: Color(0xFF9E9EA8),
    locked: Color(0xFF80808A),
    accent: Color(0xFFD6B46E),
    fill: Color(0xFFF5F5F3),
    hover: Color(0xFFFFFFFF),
    onFill: Color(0xFF0D0D0F),
    soft: Color(0xFF1F1F24),
    credit: Color(0xFF8CC5A3),
    warning: Color(0xFF1A1613),
    warningLine: Color(0x38E5A54B),
    onWarning: Color(0xFFE5A54B),
    error: Color(0xFFF69486),
    shade: Color(0xA3000000),
    slot: Color(0xFF000000),
    rosette: Color(0x24D6B46E),
    open: Color(0xFF2B2B31),
    idle: Color(0xFF1E1E24),
    idleLine: Color(0x24FFFFFF),
    onIdle: Color(0xFFB4B4BD),
  );

  static SahlColors of(BuildContext context) => Theme.of(context).extension<SahlColors>()!;

  // one theme never changes a single token, and the two themes switch without a blend
  @override
  SahlColors copyWith() => this;

  @override
  SahlColors lerp(SahlColors? other, double t) => t < 0.5 || other == null ? this : other;
}
