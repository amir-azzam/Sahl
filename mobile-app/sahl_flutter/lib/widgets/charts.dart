import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../util/txn_info.dart';

/// The last [count] days, oldest first.
List<DateTime> lastDays(int count) {
  final today = dayOf(now());
  return [for (var i = count - 1; i >= 0; i--) DateTime(today.year, today.month, today.day - i)];
}

/// The balance at the end of each day, worked backwards from the balance now.
Map<DateTime, int> closingBalances(List<Txn> transactions, int balance, List<DateTime> days) {
  return {
    for (final day in days)
      day: balance -
          transactions
              .where((txn) => dayOf(txn.time).isAfter(day))
              .fold(0, (sum, txn) => sum + walletChange(txn)),
  };
}

/// Whole pounds for the two ends of the chart, rounded to the nearest one.
String pounds(int piastres) {
  final rounded = (piastres.abs() + 50) ~/ 100 * 100;
  return amountText(piastres < 0 ? -rounded : rounded).split('.').first;
}

/// The balance of the last 7 days, with a champagne dot at today.
class BalanceChart extends StatelessWidget {
  const BalanceChart({super.key, required this.transactions, required this.balance});

  final List<Txn> transactions;
  final int balance;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final days = lastDays(7);
    final values = closingBalances(transactions, balance, days).values.toList();
    final change = transactions
        .where((txn) => !dayOf(txn.time).isBefore(days.first))
        .fold(0, (sum, txn) => sum + walletChange(txn));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text.rich(TextSpan(children: [
          TextSpan(text: signedEgp(change), style: sans(14, 20, 600, change > 0 ? c.credit : c.ink)),
          TextSpan(text: '  since ${shortDate(days.first)}', style: sans(14, 20, 400, c.secondary)),
        ])),
        const SizedBox(height: 8),
        Semantics(
          label: 'Balance from ${formatEgp(values.first)} to ${formatEgp(values.last)} in 7 days',
          child: SizedBox(
            height: 56,
            width: double.infinity,
            child: CustomPaint(painter: _Line(values, c.ink, c.accent)),
          ),
        ),
        const SizedBox(height: 4),
        Row(
          children: [
            Expanded(child: Text('${shortDate(days.first)}  ${pounds(values.first)}', style: sans(12, 16, 400, c.muted))),
            Text('Today  ${pounds(values.last)}', style: sans(12, 16, 400, c.muted)),
          ],
        ),
      ],
    );
  }
}

class _Line extends CustomPainter {
  _Line(this.values, this.ink, this.accent);

  final List<int> values;
  final Color ink, accent;

  @override
  void paint(Canvas canvas, Size size) {
    const halo = 9.5;
    final low = values.reduce(min);
    final spread = max(1, values.reduce(max) - low);
    Offset at(int i) => Offset(
          i * (size.width - halo) / (values.length - 1),
          size.height - halo - (values[i] - low) / spread * (size.height - halo * 2),
        );
    final path = Path()..moveTo(at(0).dx, at(0).dy);
    for (var i = 1; i < values.length; i++) {
      path.lineTo(at(i).dx, at(i).dy);
    }
    canvas
      ..drawPath(
          path,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2
            ..strokeJoin = StrokeJoin.round
            ..strokeCap = StrokeCap.round
            ..color = ink)
      ..drawCircle(at(values.length - 1), halo, Paint()..color = accent.withValues(alpha: 0.2))
      ..drawCircle(at(values.length - 1), 5.5, Paint()..color = accent);
  }

  @override
  bool shouldRepaint(_Line old) =>
      old.values.join() != values.join() || old.ink != ink || old.accent != accent;
}

/// Money in and money out for each day, as square bars.
class FlowChart extends StatelessWidget {
  const FlowChart({super.key, required this.transactions, required this.count, required this.isIn});

  final List<Txn> transactions;
  final int count;
  final bool isIn;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final days = lastDays(count);
    final sums = [
      for (final day in days)
        transactions
            .where((txn) => isMoneyIn(txn) == isIn && dayOf(txn.time) == day)
            .fold(0, (sum, txn) => sum + walletAmount(txn)),
    ];
    final highest = sums.reduce(max);
    final top = max(1, highest);
    final name = isIn ? 'Money in' : 'Money out';
    final scale = highest == 0 ? 'Nothing in $count days' : 'Top line ${formatEgp(highest)}';
    final line = BorderSide(color: c.line);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 12,
          children: [
            Text('$name each day', style: sans(12, 16, 500, c.secondary)),
            Text(scale, style: sans(12, 16, 500, c.secondary)),
          ],
        ),
        const SizedBox(height: 6),
        Semantics(
          label: '$name for each of the last $count days. $scale',
          child: Container(
            height: 74,
            // the tallest bar reaches the top line, and every bar stands on zero
            decoration: BoxDecoration(border: Border(top: line, bottom: line)),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final sum in sums)
                  Expanded(
                    child: Container(
                      height: max(2, 72 * (sum / top)),
                      margin: EdgeInsets.symmetric(horizontal: count > 7 ? 1 : 4),
                      color: sum == 0 ? c.line : (isIn ? c.credit : c.ink),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 4),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(shortDate(days.first), style: sans(12, 16, 400, c.muted)),
            Text('Today', style: sans(12, 16, 400, c.muted)),
          ],
        ),
      ],
    );
  }
}
