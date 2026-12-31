import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import 'buttons.dart';
import 'sheets.dart';
import 'ui.dart';
import 'wordmark.dart';

/// A printed receipt with a torn lower edge. It shows its amounts when it opens,
/// also while the balance is hidden. When money is hidden after that, by leaving
/// the app for one, the amounts become dots.
class PaperReceipt extends StatefulWidget {
  const PaperReceipt({super.key, required this.rows});

  /// label and value; the reference and phone numbers are set in the mono font
  final List<(String, String)> rows;

  @override
  State<PaperReceipt> createState() => _PaperReceiptState();
}

class _PaperReceiptState extends State<PaperReceipt> {
  late final int _hidesAtOpen;

  @override
  void initState() {
    super.initState();
    _hidesAtOpen = AppScope.read(context).privacy.hides;
  }

  @override
  Widget build(BuildContext context) {
    final privacy = AppScope.of(context).privacy;
    final isMasked = privacy.isHidden && privacy.hides != _hidesAtOpen;
    // rows that arrive as dots belong to a page that has its own Show button
    final canShow = isMasked && widget.rows.any((row) => row.$2.endsWith('EGP') && row.$2 != hiddenMoney);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _paper(isMasked),
        if (canShow)
          Center(child: TextLink('Show amounts', onPressed: () => showMoney(context))),
      ],
    );
  }

  Widget _paper(bool isMasked) => Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        decoration: const BoxDecoration(
          boxShadow: [BoxShadow(color: Color(0x1F111113), blurRadius: 16, offset: Offset(0, 8))],
        ),
        child: ClipPath(
          clipper: _Torn(),
          child: Container(
            color: SahlColors.paper,
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Wordmark(height: 22, color: SahlColors.onPaper),
                const SizedBox(height: 12),
                for (final (label, value) in widget.rows)
                  DetailRow(label, isMasked && value.endsWith('EGP') ? hiddenMoney : value,
                      color: SahlColors.onPaper,
                      isMono: label == 'Reference' || label == 'Phone number'),
              ],
            ),
          ),
        ),
      );
}

class _Torn extends CustomClipper<Path> {
  @override
  Path getClip(Size size) {
    const tooth = 6.0;
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width, size.height - tooth);
    final count = (size.width / (tooth * 2)).ceil();
    final width = size.width / count;
    for (var i = count; i > 0; i--) {
      path
        ..lineTo(width * (i - 0.5), size.height)
        ..lineTo(width * (i - 1), size.height - tooth);
    }
    return path..close();
  }

  @override
  bool shouldReclip(_Torn oldClipper) => false;
}

/// The rows of one finished money action.
List<(String, String)> receiptRows(Receipt receipt, {required String amountLabel, String? to}) => [
      if (to != null) ('To', to),
      (amountLabel, formatEgp(receipt.amount)),
      ('Fee (1%)', formatEgp(receipt.fee)),
      if (receipt.kind == 'Cash in')
        ('Added to wallet', formatEgp(receipt.amount - receipt.fee))
      else
        ('Total from wallet', formatEgp(receipt.amount + receipt.fee)),
      ('Time', dateAndTime(receipt.time)),
      ('Reference', receipt.ref),
    ];

class ReceiptScreen extends StatelessWidget {
  const ReceiptScreen({super.key, required this.title, required this.rows, this.extra});

  final String title;
  final List<(String, String)> rows;
  final Widget? extra;

  @override
  Widget build(BuildContext context) => SahlPage(
        title: title,
        children: [
          PaperReceipt(rows: rows),
          const SizedBox(height: 16),
          if (extra != null) ...[extra!, const SizedBox(height: 8)],
          AppButton('Done', onPressed: () => Navigator.popUntil(context, (route) => route.isFirst)),
          const SizedBox(height: 8),
          Text('The receipt stays in History.', textAlign: TextAlign.center, style: sans(13, 20)),
        ],
      );
}
