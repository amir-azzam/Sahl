import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import '../util/phone.dart';
import '../widgets/buttons.dart';
import '../widgets/charts.dart';
import '../widgets/icons.dart';
import '../widgets/notice_banner.dart';
import '../widgets/request_tile.dart';
import '../widgets/sheets.dart';
import '../widgets/txn_row.dart';
import '../widgets/ui.dart';
import 'bills_screen.dart';
import 'deposit_screen.dart';
import 'recharge_screen.dart';
import 'send_screen.dart';
import 'tabs_screen.dart';
import 'tuition_screen.dart';
import 'withdraw_screen.dart';

const _recentShown = 5;

/// Name and number, so somebody can send money here.
void showReceiveSheet(BuildContext context) {
  final services = AppScope.read(context);
  final profile = services.wallet.profile;
  if (profile == null) return;
  showSheet<void>(
    context,
    'Receive money',
    Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DetailRow('Wallet', profile.name),
        DetailRow('Phone number', phoneText(profile.phone), isMono: true),
        const SizedBox(height: 12),
        AppButton('Copy number', icon: 'copy', look: ButtonLook.quiet, onPressed: () {
          Clipboard.setData(ClipboardData(text: profile.phone));
          services.toast('Phone number copied');
        }),
      ],
    ),
  );
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.onHistory});

  final VoidCallback onHistory;

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final wallet = services.wallet;
    final isHidden = services.privacy.isHidden;
    final profile = wallet.profile;
    final c = SahlColors.of(context);
    final toAnswer = wallet.requests.where((r) => !r.isMine && r.isWaiting);

    return RefreshIndicator(
      onRefresh: wallet.refreshAll,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const TabHeader(),
            if (profile == null)
              LoadMessage(error: wallet.error, onRetry: wallet.refreshAll)
            else ...[
              ErrorText(wallet.error),
              for (final notice in profile.notifications.take(1))
                NoticeBanner(notice: notice, isLimited: profile.isLimited),
              const SizedBox(height: 12),
              Row(
                children: [
                  Flexible(child: Text('Wallet balance', style: sans(14, 20, 500, c.secondary))),
                  const SizedBox(width: 12),
                  PillButton(isHidden ? 'Show' : 'Hide',
                      icon: isHidden ? 'eye' : 'hide', onPressed: () => toggleMoney(context)),
                ],
              ),
              _Balance(balance: profile.balance, isHidden: isHidden),
              if (!isHidden && wallet.isLoaded)
                BalanceChart(transactions: wallet.transactions, balance: profile.balance),
              const SizedBox(height: 20),
              _Actions(isLimited: profile.isLimited),
              const SizedBox(height: 16),
              _Services(isLimited: profile.isLimited),
              if (toAnswer.isNotEmpty) const SectionTitle('Money requests'),
              for (final request in toAnswer) RequestTile(key: ValueKey(request.id), request: request),
              SectionTitle('Recent activity',
                  end: TextLink('View all', padding: const EdgeInsets.only(left: 8), onPressed: onHistory)),
              if (!wallet.isLoaded)
                const LoadMessage()
              else ...[
                // waiting deposits lead the list. They are not in the balance yet.
                for (final deposit in wallet.pendingDeposits)
                  ListRow(
                    key: ValueKey('pending-${deposit.id}'),
                    leading: const Avatar(icon: 'clock'),
                    title: 'Deposit',
                    subtitle: 'Pending bank approval',
                    end: MoneyText(deposit.net, style: sans(15, 20, 600, c.muted)),
                    onTap: () => openPage(context, PendingDepositScreen(id: deposit.id)),
                  ),
                if (wallet.transactions.isEmpty && wallet.pendingDeposits.isEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child:
                        Text('Your payments and deposits will appear here.', style: sans(14, 20, 400, c.muted)),
                  )
                else
                  ...activityRows(context, wallet.transactions.take(_recentShown).toList(),
                      all: wallet.transactions, balance: profile.balance),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _Balance extends StatelessWidget {
  const _Balance({required this.balance, required this.isHidden});

  final int balance;
  final bool isHidden;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: FittedBox(
        fit: BoxFit.scaleDown,
        alignment: Alignment.centerLeft,
        child: Text.rich(
          TextSpan(children: [
            TextSpan(text: isHidden ? '••••••' : amountText(balance), style: sans(44, 52, 600, c.ink)),
            // the space has the size of the digits, so it shows between them and EGP
            TextSpan(text: '\u00a0', style: sans(36, 52)),
            TextSpan(text: 'EGP', style: sans(18, 24, 500, c.secondary)),
          ]),
          key: const ValueKey('balance'),
          semanticsLabel: isHidden ? 'Balance hidden' : formatEgp(balance),
        ),
      ),
    );
  }
}

/// The four actions keep their places. A locked one stays where it is.
class _Actions extends StatelessWidget {
  const _Actions({required this.isLimited});

  final bool isLimited;

  @override
  Widget build(BuildContext context) {
    final actions = [
      ('Send', 'send', true, () => openPage(context, const SendScreen())),
      ('Receive', 'receive', false, () => showReceiveSheet(context)),
      ('Deposit', 'deposit', true, () => openPage(context, const DepositScreen())),
      ('Withdraw', 'withdraw', false, () => openPage(context, const WithdrawScreen())),
    ];
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (label, icon, needsFull, open) in actions)
          SizedBox(
            width: 52,
            child: _RoundAction(
              label: label,
              icon: icon,
              isLocked: isLimited && needsFull,
              isLead: icon == 'send' && !isLimited,
              isOpen: isLimited && !needsFull,
              // the last label may be wider than its circle, so it grows inwards
              labelAlignment: icon == 'withdraw' ? Alignment.centerRight : Alignment.center,
              onTap: open,
            ),
          ),
      ],
    );
  }
}

class _RoundAction extends StatelessWidget {
  const _RoundAction({
    required this.label,
    required this.icon,
    required this.isLocked,
    required this.isLead,
    required this.isOpen,
    required this.labelAlignment,
    required this.onTap,
  });

  final String label, icon;
  final bool isLocked, isLead, isOpen;
  final Alignment labelAlignment;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    return Semantics(
      button: true,
      enabled: !isLocked,
      label: isLocked ? '$label, locked' : label,
      excludeSemantics: true,
      child: InkWell(
        key: ValueKey('action-$icon'),
        onTap: isLocked ? null : onTap,
        borderRadius: BorderRadius.circular(16),
        child: Column(
          children: [
            Container(
              width: 52,
              height: 52,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: isLocked ? null : (isLead ? c.fill : (isOpen ? c.open : c.raised)),
                border: isLocked ? Border.all(color: c.line) : null,
              ),
              child: SahlIcon(isLocked ? 'lock' : icon,
                  color: isLocked ? c.locked : (isLead ? c.onFill : c.ink)),
            ),
            const SizedBox(height: 8),
            SizedBox(
              height: MediaQuery.textScalerOf(context).scale(16),
              child: OverflowBox(
                // as wide as the circle at least, so a short label stays centred under it
                minWidth: 52,
                maxWidth: 80,
                alignment: labelAlignment,
                child: Text(label,
                    textAlign: TextAlign.center,
                    softWrap: false,
                    style: sans(13, 16, isLocked ? 400 : 500, isLocked ? c.locked : c.ink)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Services extends StatelessWidget {
  const _Services({required this.isLimited});

  final bool isLimited;

  @override
  Widget build(BuildContext context) {
    final c = SahlColors.of(context);
    final services = [
      ('Bills', 'bills', const BillsScreen()),
      ('Tuition', 'tuition', const TuitionScreen()),
      ('Recharge', 'phone', const RechargeScreen()),
    ];
    return Row(
      children: [
        for (final (index, (label, icon, page)) in services.indexed) ...[
          if (index > 0) const SizedBox(width: 8),
          Expanded(
            child: Semantics(
              button: true,
              enabled: !isLimited,
              label: isLimited ? '$label, locked' : label,
              excludeSemantics: true,
              child: Material(
                color: isLimited ? Colors.transparent : c.raised,
                shape: StadiumBorder(side: isLimited ? BorderSide(color: c.line) : BorderSide.none),
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  key: ValueKey('service-$icon'),
                  onTap: isLimited ? null : () => openPage(context, page),
                  child: SizedBox(
                    height: 44,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          children: [
                            SahlIcon(isLimited ? 'lock' : icon, size: 18, color: isLimited ? c.locked : c.secondary),
                            const SizedBox(width: 6),
                            Text(label, style: sans(13, 16, isLimited ? 400 : 500, isLimited ? c.locked : c.ink)),
                          ],
                        ),
                      ),
                    ),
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
