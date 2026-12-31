import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/colors.dart';
import '../theme/theme.dart';
import '../util/dates.dart';
import '../util/money.dart';
import '../widgets/action.dart';
import '../widgets/buttons.dart';
import '../widgets/card_face.dart';
import '../widgets/icons.dart';
import '../widgets/sheets.dart';
import '../widgets/ui.dart';
import 'tabs_screen.dart';
import 'test_shop_screen.dart';

const _limits = [20000, 50000, 100000, 200000];
const _minLimit = 5000;
const _maxLimit = 500000;

class CardScreen extends StatefulWidget {
  const CardScreen({super.key});

  @override
  State<CardScreen> createState() => _CardScreenState();
}

class _CardScreenState extends State<CardScreen> with ActionRunner {
  final _limit = TextEditingController();
  int _chosen = 50000;
  Timer? _clock;

  @override
  void initState() {
    super.initState();
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (AppScope.read(context).wallet.card?.isLive ?? false) setState(() {});
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    _limit.dispose();
    super.dispose();
  }

  Future<void> _toggleDetails(VirtualCard card) async {
    final services = AppScope.read(context);
    if (services.privacy.secrets != null) {
      services.privacy.hideSecrets();
      return;
    }
    await askPin(
      context,
      title: 'Show card details',
      button: 'Show card details',
      text: 'The number and CVV hide after 30 seconds.',
      onPin: (pin) => services.privacy.reveal(card.id, () => services.api.revealCard(pin)),
    );
  }

  Future<void> _freeze(bool isFrozen) => run(() async {
        final services = AppScope.read(context);
        services.wallet.setCard(await services.api.setCardFrozen(isFrozen));
      });

  Future<void> _end(VirtualCard card) async {
    final services = AppScope.read(context);
    final left = services.privacy.isHidden ? 'What is left' : formatEgp(card.left);
    final isSure = await confirmAction(context,
        title: 'End this card now?',
        text: '$left goes back to your wallet and this number stops working.',
        button: 'End card',
        isDanger: true);
    if (!isSure || !mounted) return;
    await run(() async {
      final ended = await services.api.endCard();
      services.privacy.hideSecrets();
      services.wallet.setCard(ended);
      services.wallet.refreshAll();
    });
  }

  Future<void> _create(int limit) async {
    final services = AppScope.read(context);
    final isDone = await askPin(
      context,
      title: 'Create 24-hour card',
      button: 'Create card for ${formatEgp(limit + feeOf(limit))}',
      rows: paymentRows(limit, amountLabel: 'Spending limit'),
      text: 'You don’t get the fee back.',
      onPin: (pin) async => services.wallet.setCard(await services.api.createCard(limit, pin)),
    );
    if (!isDone) return;
    _limit.clear();
    services.wallet.refreshAll();
  }

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final wallet = services.wallet;
    final card = wallet.card;
    final isLive = card?.isLive ?? false;

    return RefreshIndicator(
      onRefresh: wallet.refreshAll,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const TabHeader(title: '24-hour card'),
            if (!wallet.isLoaded)
              LoadMessage(error: wallet.error, onRetry: wallet.refreshAll)
            else ...[
              if (card != null)
                CardFace(card: card, secrets: services.privacy.secretsCardId == card.id ? services.privacy.secrets : null),
              if (card != null && isLive) ..._live(card),
              if (card != null && !isLive) ..._over(card),
              if (!isLive)
                if (wallet.profile?.isLimited ?? true) _lockedPanel(card != null) else ..._form(card != null),
              ErrorText(error),
            ],
          ],
        ),
      ),
    );
  }

  Widget _money(List<(String, int)> values) {
    final c = SahlColors.of(context);
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      spacing: 16,
      runSpacing: 8,
      children: [
        for (final (label, value) in values)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: sans(13, 20, 400, c.muted)),
              MoneyText(value),
            ],
          ),
      ],
    );
  }

  Widget _amountsHeader(String title) {
    final isHidden = AppScope.of(context).privacy.isHidden;
    return SectionTitle(title,
        end: PillButton(isHidden ? 'Show' : 'Hide',
            icon: isHidden ? 'eye' : 'hide', onPressed: () => toggleMoney(context)));
  }

  List<Widget> _live(VirtualCard card) {
    final c = SahlColors.of(context);
    final privacy = AppScope.of(context).privacy;
    final left = card.expiresAt.difference(now());
    final hours = (left.inMinutes / 60).ceil();
    final leftText = left.inMinutes >= 60
        ? '$hours hours left'
        : '${left.isNegative ? 0 : (left.inSeconds / 60).ceil()} min left';
    final ends = card.expiresAt;
    return [
      const SizedBox(height: 20),
      Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        children: [
          Text(leftText, style: sans(17, 24, 600)),
          Text('Ends ${dateAndTime(ends)}', style: sans(13, 20, 400, c.muted)),
        ],
      ),
      const SizedBox(height: 8),
      HourBar(left: left),
      _amountsHeader('Card balance'),
      _money([('Limit', card.limit), ('Spent', card.spent), ('Left', card.left)]),
      const SizedBox(height: 20),
      AppButton(
        privacy.secrets == null ? 'Show card details' : 'Hide card details',
        icon: privacy.secrets == null ? 'eye' : 'hide',
        onPressed: () => _toggleDetails(card),
      ),
      const SizedBox(height: 16),
      Panel(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Column(
          children: [
            MergeSemantics(
              child: ListRow(
                leading: const SahlIcon('freeze'),
                title: 'Freeze card',
                subtitle: 'Payments stop until you unfreeze it',
                onTap: () => _freeze(!card.isFrozen),
                end: Switch(value: card.isFrozen, onChanged: isBusy ? null : _freeze),
              ),
            ),
            const Divider(height: 1),
            ListRow(
              leading: SahlIcon('close', color: c.error),
              title: 'End card',
              titleColor: c.error,
              subtitle: 'Unused balance returns to your wallet',
              onTap: () => _end(card),
              end: const SahlIcon('next'),
            ),
          ],
        ),
      ),
      ..._purchases(card, 'Purchases'),
      Center(child: TextLink('Test shop', onPressed: () => openPage(context, const TestShopScreen()))),
    ];
  }

  List<Widget> _over(VirtualCard card) => [
        _amountsHeader(card.status == 'expired' ? 'Card expired' : 'Card ended'),
        _money([('Limit', card.limit), ('Spent', card.spent), ('Back in your wallet', card.returned)]),
        ..._purchases(card, 'Bought with this card'),
      ];

  List<Widget> _purchases(VirtualCard card, String title) => [
        SectionTitle(title),
        if (card.purchases.isEmpty) Text('Your purchases with this card will appear here.', style: sans(14, 20)),
        for (final item in card.purchases)
          ListRow(
            title: item.shop,
            subtitle: dateAndTime(item.time),
            end: MoneyText(-item.amount, isSigned: true),
          ),
      ];

  /// No new card while the wallet only lets money out.
  Widget _lockedPanel(bool hasOldCard) {
    final c = SahlColors.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 24),
      child: Panel(
        child: Column(
          children: [
            SahlIcon('lock', size: 24, color: c.locked),
            const SizedBox(height: 8),
            Text(hasOldCard ? 'New card locked' : 'Card locked', style: sans(17, 24, 600)),
            const SizedBox(height: 4),
            Text('This service is locked until we approve your National ID.',
                textAlign: TextAlign.center, style: sans(14, 20, 400, c.secondary)),
          ],
        ),
      ),
    );
  }

  List<Widget> _form(bool hasOldCard) {
    final money = readMoney(_limit.text, min: _minLimit, max: _maxLimit);
    final limit = _limit.text.isEmpty ? _chosen : money.piastres;
    return [
      SectionTitle(hasOldCard ? 'New card' : 'Choose a spending limit'),
      Text('A card number that works for one day. Unspent money returns to your wallet.', style: sans(14, 20)),
      const SizedBox(height: 12),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final value in _limits)
            Semantics(
              selected: _limit.text.isEmpty && _chosen == value,
              child: AppButton(
                formatEgp(value).replaceFirst('.00', ''),
                isWide: false,
                height: 44,
                look: _limit.text.isEmpty && _chosen == value ? ButtonLook.filled : ButtonLook.quiet,
                onPressed: () => setState(() {
                  _chosen = value;
                  _limit.clear();
                }),
              ),
            ),
        ],
      ),
      const SizedBox(height: 16),
      LabeledField(
        label: 'Custom limit',
        controller: _limit,
        hint: '50 to 5,000',
        suffix: 'EGP',
        keyboard: const TextInputType.numberWithOptions(decimal: true),
        error: money.error,
        onChanged: (_) => setState(() {}),
      ),
      const SizedBox(height: 12),
      ...feeRows(limit, amountLabel: 'Spending limit'),
      const SizedBox(height: 16),
      AppButton(
        'Create card',
        look: limit == null ? ButtonLook.idle : ButtonLook.filled,
        onPressed: limit == null ? null : () => _create(limit),
      ),
    ];
  }
}
