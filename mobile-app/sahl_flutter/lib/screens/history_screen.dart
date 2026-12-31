import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/txn_info.dart';
import '../widgets/buttons.dart';
import '../widgets/charts.dart';
import '../widgets/sheets.dart';
import '../widgets/txn_row.dart';
import '../widgets/ui.dart';
import 'tabs_screen.dart';

const _filters = <String, Set<String>>{
  'All': {},
  'Transfers': {'Send money'},
  'Deposits': {'Cash in'},
  'Withdrawals': {'Cash out'},
  'Payments': {'Bill', 'Tuition', 'Mobile recharge'},
  'Card': {'24-hour card', 'Card refund'},
};

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  String _filter = 'All';
  int _days = 7;
  bool _isIn = false;

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final wallet = services.wallet;
    final isHidden = services.privacy.isHidden;
    final c = SahlColors.of(context);
    final kinds = _filters[_filter]!;
    final rows = wallet.transactions.where((t) => kinds.isEmpty || kinds.contains(t.kind)).toList();

    // every part keeps the page margin itself, so the filter row can reach both screen edges
    const margin = EdgeInsets.symmetric(horizontal: 20);
    List<Widget> inset(List<Widget> children) =>
        [for (final child in children) Padding(padding: margin, child: child)];

    return RefreshIndicator(
      onRefresh: wallet.refreshAll,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 8, bottom: 24),
        children: [
          ...inset([
            const TabHeader(title: 'History'),
            if (!wallet.isLoaded)
              LoadMessage(error: wallet.error, onRetry: wallet.refreshAll)
            else ...[
              Align(
                alignment: Alignment.centerRight,
                child: PillButton(isHidden ? 'Show' : 'Hide',
                    icon: isHidden ? 'eye' : 'hide', onPressed: () => toggleMoney(context)),
              ),
              const SizedBox(height: 8),
              Segmented(
                options: const ['7 days', '30 days'],
                selected: '$_days days',
                onSelected: (value) => setState(() => _days = value == '7 days' ? 7 : 30),
              ),
              const SizedBox(height: 12),
              _totals(wallet.transactions, c),
              if (!isHidden) ...[
                const SizedBox(height: 12),
                FlowChart(transactions: wallet.transactions, count: _days, isIn: _isIn),
              ],
              const SizedBox(height: 20),
            ],
          ]),
          if (wallet.isLoaded) ...[
            // one row that scrolls sideways
            SingleChildScrollView(
              key: const ValueKey('history-filters'),
              scrollDirection: Axis.horizontal,
              padding: margin,
              child: Row(
                children: [
                  for (final (index, name) in _filters.keys.indexed) ...[
                    if (index > 0) const SizedBox(width: 8),
                    Semantics(
                      selected: name == _filter,
                      child: AppButton(
                        name,
                        isWide: false,
                        height: 44,
                        look: name == _filter ? ButtonLook.filled : ButtonLook.quiet,
                        onPressed: () => setState(() => _filter = name),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            ...inset([
              const SizedBox(height: 8),
              if (rows.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 16),
                  child: Text('Your payments and deposits will appear here.', style: sans(14, 20, 400, c.muted)),
                )
              else
                ...activityRows(context, rows, all: wallet.transactions, balance: wallet.profile?.balance ?? 0),
            ]),
          ],
        ],
      ),
    );
  }

  /// Money in and money out of the chosen days. A tap picks what the chart shows.
  Widget _totals(List<Txn> transactions, SahlColors c) {
    final first = lastDays(_days).first;
    int total(bool isIn) => transactions
        .where((t) => isMoneyIn(t) == isIn && !dayOf(t.time).isBefore(first))
        .fold(0, (sum, t) => sum + walletAmount(t));
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final isIn in [true, false]) ...[
          if (!isIn) const SizedBox(width: 8),
          Expanded(
            child: Semantics(
              selected: _isIn == isIn,
              child: InkWell(
                onTap: () => setState(() => _isIn = isIn),
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: _isIn == isIn ? c.raised : null,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(isIn ? 'Money in' : 'Money out', style: sans(13, 20, 400, c.secondary)),
                      FittedBox(fit: BoxFit.scaleDown, child: MoneyText(total(isIn))),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}
