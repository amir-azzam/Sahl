import 'package:material_ui/material_ui.dart';

import '../theme/colors.dart';
import '../theme/theme.dart';
import 'icons.dart';

enum ButtonLook { filled, quiet, idle, danger }

/// [idle] looks not ready, but a tap still says what is missing.
class AppButton extends StatelessWidget {
  const AppButton(
    this.label, {
    super.key,
    required this.onPressed,
    this.look = ButtonLook.filled,
    this.icon,
    this.isBusy = false,
    this.isWide = true,
    this.height = 52,
  });

  final String label;
  final VoidCallback? onPressed;
  final ButtonLook look;
  final String? icon;
  final bool isBusy, isWide;
  final double height;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final (background, foreground, border) = switch (look) {
      ButtonLook.filled => (c.fill, c.onFill, Colors.transparent),
      ButtonLook.quiet => (c.raised, c.ink, Colors.transparent),
      ButtonLook.idle => (c.idle, c.onIdle, c.idleLine),
      ButtonLook.danger => (SahlColors.danger, Colors.white, Colors.transparent),
    };
    final child = TextButton(
      onPressed: isBusy ? null : onPressed,
      style: TextButton.styleFrom(
        backgroundColor: background,
        foregroundColor: foreground,
        disabledBackgroundColor: c.idle,
        disabledForegroundColor: c.onIdle,
        minimumSize: Size(44, height),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: border),
        ),
        textStyle: sans(15, 20, look == ButtonLook.idle ? 500 : 600),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (isBusy) ...[
            const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
            const SizedBox(width: 8),
          ] else if (icon != null) ...[
            SahlIcon(icon!, color: foreground),
            const SizedBox(width: 8),
          ],
          Flexible(child: Text(label, textAlign: TextAlign.center)),
        ],
      ),
    );
    return isWide ? SizedBox(width: double.infinity, child: child) : child;
  }
}

/// A text link: ink with an underline.
class TextLink extends StatelessWidget {
  const TextLink(this.label,
      {super.key, required this.onPressed, this.color, this.padding = const EdgeInsets.symmetric(horizontal: 4)});

  final String label;
  final VoidCallback? onPressed;
  final Color? color;

  /// zero on the side where the words must end on the page margin
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    final ink = color ?? SahlColors.of(context).ink;
    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: ink,
        minimumSize: const Size(44, 44),
        padding: padding,
      ),
      child: Text(label,
          style: sans(14, 20, 600).copyWith(
              decoration: TextDecoration.underline, decorationColor: SahlColors.of(context).edge)),
    );
  }
}

class RoundIconButton extends StatelessWidget {
  const RoundIconButton(this.icon, {super.key, required this.label, required this.onPressed});

  final String icon, label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
        onPressed: onPressed,
        tooltip: label,
        constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
        icon: SahlIcon(icon, color: SahlColors.of(context).secondary),
      );
}

/// Show or hide, a 38 px shape inside a 44 px target.
class PillButton extends StatelessWidget {
  const PillButton(this.label, {super.key, required this.icon, required this.onPressed});

  final String label, icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        backgroundColor: c.raised,
        foregroundColor: c.secondary,
        minimumSize: const Size(44, 38),
        tapTargetSize: MaterialTapTargetSize.padded,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        textStyle: sans(14, 20, 600),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          SahlIcon(icon, size: 18, color: c.secondary),
          const SizedBox(width: 6),
          Text(label),
        ],
      ),
    );
  }
}
