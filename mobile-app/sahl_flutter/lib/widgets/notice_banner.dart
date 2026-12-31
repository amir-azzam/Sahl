import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../screens/kyc_screen.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import 'buttons.dart';
import 'icons.dart';
import 'ui.dart';

class NoticeBanner extends StatelessWidget {
  const NoticeBanner({super.key, required this.notice, required this.isLimited});

  final Notice notice;
  final bool isLimited;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final (background, border, mark) = switch (notice.level) {
      'error' => (
          Color.alphaBlend(c.error.withValues(alpha: 0.05), c.surface),
          c.error.withValues(alpha: 0.42),
          c.error,
        ),
      'warning' => (c.warning, c.warningLine, c.onWarning),
      _ => (c.surface, c.line, c.secondary),
    };
    final icon = switch (notice.id) {
      'kyc_pending' => 'clock',
      'account_paused' => 'lock',
      'kyc_rejected' => 'alert',
      _ => 'id',
    };
    final label = notice.action == 'view_status'
        ? 'View status'
        : (isLimited ? 'Upload National ID' : 'Upload');
    final button = AppButton(
      label,
      height: 44,
      isWide: false,
      look: isLimited && notice.action == 'upload_id' ? ButtonLook.filled : ButtonLook.quiet,
      onPressed: () => openPage(context, const KycScreen()),
    );
    // a narrow phone or large text has no room for the button beside the words
    final isStacked = isLimited ||
        MediaQuery.textScalerOf(context).scale(10) > 11.5 ||
        MediaQuery.sizeOf(context).width < 380;
    final words = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SahlIcon(icon, size: 22, color: mark),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(notice.shortTitle, style: sans(14, 20, 600)),
              Text(notice.shortText, style: sans(13, 18, 400, c.secondary)),
            ],
          ),
        ),
      ],
    );
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: border),
      ),
      child: isStacked
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [words, const SizedBox(height: 10), button],
            )
          : Row(children: [Expanded(child: words), const SizedBox(width: 8), button]),
    );
  }
}
