import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../state/app_scope.dart';
import '../theme/theme.dart';
import '../util/money.dart';
import 'action.dart';
import 'buttons.dart';
import 'receipt.dart';
import 'sheets.dart';
import 'ui.dart';

const _statusNames = {'paid': 'Paid', 'declined': 'Declined', 'cancelled': 'Cancelled'};

/// One money request. Home, Friends and a friend's page show the same one.
class RequestTile extends StatefulWidget {
  const RequestTile({super.key, required this.request, this.onChanged});

  final MoneyRequest request;
  final VoidCallback? onChanged;

  @override
  State<RequestTile> createState() => _RequestTileState();
}

class _RequestTileState extends State<RequestTile> with ActionRunner {
  MoneyRequest get request => widget.request;

  Future<void> _reload() async {
    final wallet = AppScope.read(context).wallet;
    widget.onChanged?.call();
    await wallet.refreshAll();
  }

  Future<void> _pay() async {
    final services = AppScope.read(context);
    final navigator = services.navigator.currentState!;
    // the Pay sheet names the amount and the total, so hidden money is unlocked first
    if (services.privacy.isHidden && !await showMoney(context)) return;
    if (!mounted) return;
    Receipt? receipt;
    final isPaid = await askPin(
      context,
      title: 'Pay ${request.person.name}',
      button: 'Pay ${formatEgp(request.amount + feeOf(request.amount))}',
      // the app can leave the screen while the sheet is open, which hides them again
      hiddenButton: 'Pay',
      rows: [
        Builder(
          builder: (context) => Column(
            children: paymentRows(request.amount,
                to: request.person.name, isHidden: AppScope.of(context).privacy.isHidden),
          ),
        ),
      ],
      onPin: (pin) async {
        try {
          receipt = await services.api.payRequest(request.id, pin);
        } on ApiException {
          services.wallet.refreshAll();
          rethrow;
        }
      },
    );
    // paying takes this request off Home, so nothing here can depend on this tile any more
    widget.onChanged?.call();
    if (!isPaid) return;
    services.wallet.refreshAll();
    navigator.push(MaterialPageRoute(
        builder: (_) => ReceiptScreen(
            title: 'Money sent',
            rows: receiptRows(receipt!, amountLabel: 'Amount', to: request.person.name))));
  }

  Future<void> _close() async {
    if (request.isMine &&
        !await confirmAction(context,
            title: 'Cancel this request?',
            text: '${request.person.name} will not be able to pay it.',
            button: 'Cancel request')) {
      return;
    }
    if (!mounted) return;
    final services = AppScope.read(context);
    await run(() async {
      try {
        await services.api.closeRequest(request.id, isMine: request.isMine);
      } on ApiException catch (e) {
        services.toast(e.message);
      }
      if (mounted) await _reload();
    });
  }

  @override
  Widget build(BuildContext context) {
    final services = AppScope.of(context);
    final isLimited = services.wallet.profile?.isLimited ?? true;
    final isHidden = services.privacy.isHidden;
    final amount = isHidden ? hiddenMoney : formatEgp(request.amount);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // like the other hidden amounts: a tap asks for the PIN and shows it
            InkWell(
              onTap: isHidden ? () => showMoney(context) : null,
              child: Text(
                request.isMine
                    ? 'You asked ${request.person.name} for $amount'
                    : '${request.person.name} asks you for $amount',
                style: sans(15, 20, 600),
                semanticsLabel: isHidden
                    ? (request.isMine
                        ? 'You asked ${request.person.name} for money. Amount hidden'
                        : '${request.person.name} asks you for money. Amount hidden')
                    : null,
              ),
            ),
            if (request.note.isNotEmpty) Text(request.note, style: sans(13, 20)),
            const SizedBox(height: 8),
            if (!request.isWaiting)
              Text(_statusNames[request.status] ?? request.status, style: sans(13, 20, 500))
            else if (request.isMine)
              AppButton('Cancel request', look: ButtonLook.quiet, height: 44, isBusy: isBusy, onPressed: _close)
            else
              Row(
                children: [
                  Expanded(
                    child: AppButton('Pay',
                        height: 44,
                        icon: isLimited ? 'lock' : null,
                        look: ButtonLook.quiet,
                        onPressed: isLimited ? null : _pay),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: AppButton('Decline',
                        height: 44, look: ButtonLook.quiet, isBusy: isBusy, onPressed: _close),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
