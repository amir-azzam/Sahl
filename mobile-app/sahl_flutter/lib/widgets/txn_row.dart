import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../util/txn_info.dart';
import 'buttons.dart';
import 'charts.dart';
import 'sheets.dart';
import 'ui.dart';

class TxnRow extends StatelessWidget {
  const TxnRow({super.key, required this.txn});

  final Txn txn;

  Future<void> _open(BuildContext context) async {
    if (AppScope.read(context).privacy.isHidden && !await showMoney(context)) return;
    if (!context.mounted) return;
    showSheet<void>(context, txnInfo(txn).verb, _TxnDetails(txn: txn));
  }

  @override
  Widget build(BuildContext context) {
    final info = txnInfo(txn);
    return ListRow(
      leading: info.icon.isEmpty ? Avatar(name: info.title) : Avatar(icon: info.icon),
      title: info.title,
      subtitle: '${info.verb} at ${clockText(txn.time)}',
      end: MoneyText(walletChange(txn), isSigned: true),
      onTap: () => _open(context),
    );
  }
}

/// The open receipt of one transaction. It follows the hide state, so its
/// amounts are dots again after the app was in the background.
class _TxnDetails extends StatelessWidget {
  const _TxnDetails({required this.txn});

  final Txn txn;

  @override
  Widget build(BuildContext context) {
    final isHidden = AppScope.of(context).privacy.isHidden;
    final info = txnInfo(txn);
    // a recharge's details name the credit, which is money too
    final details = isHidden ? txn.details.replaceAll(RegExp(r'\d[\d,]*\.\d{2}'), '••••••') : txn.details;
    String show(int value, [String Function(int) format = formatEgp]) => isHidden ? hiddenMoney : format(value);
    return Column(
      children: [
        DetailRow('Other side', info.title),
        if (txn.person != null) DetailRow('Phone number', phoneText(txn.person!.phone), isMono: true),
        if (const {'Bill', 'Tuition', 'Mobile recharge', '24-hour card', 'Card refund'}.contains(txn.kind))
          DetailRow('Details', details),
        DetailRow('Time', dateAndTime(txn.time)),
        DetailRow('Amount', show(txn.amount)),
        DetailRow('Fee', show(txn.isReceived ? 0 : txn.fee)),
        DetailRow('Wallet change', show(walletChange(txn), signedEgp)),
        DetailRow('Reference', txn.ref, isMono: true),
        if (isHidden) TextLink('Show amounts', onPressed: () => showMoney(context)),
      ],
    );
  }
}

/// Rows grouped by day, newest first. Older days show their closing balance.
List<Widget> activityRows(BuildContext context, List<Txn> rows,
    {required List<Txn> all, required int balance}) {
  final c = SahlColors.of(context);
  final isHidden = AppScope.of(context).privacy.isHidden;
  final closing = closingBalances(all, balance, {for (final txn in rows) dayOf(txn.time)}.toList());
  final children = <Widget>[];
  DateTime? day;
  for (final txn in rows) {
    if (dayOf(txn.time) != day) {
      day = dayOf(txn.time);
      final isToday = day == dayOf(now());
      children.add(Padding(
        padding: const EdgeInsets.only(top: 12, bottom: 4),
        child: Row(
          children: [
            Expanded(child: Text(dayName(day), style: sans(13, 20, 500, c.muted))),
            if (!isHidden && !isToday)
              Text('Balance ${formatEgp(closing[day]!)}', style: sans(13, 20, 400, c.muted)),
          ],
        ),
      ));
    }
    children.add(TxnRow(txn: txn));
  }
  return children;
}
