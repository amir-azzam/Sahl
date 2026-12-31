import '../api/models.dart';

/// Cash in is recorded before the fee. The receiver of a transfer pays no fee.
int walletAmount(Txn txn) {
  if (txn.kind == 'Cash in') return txn.amount - txn.fee;
  return isMoneyIn(txn) ? txn.amount : txn.amount + txn.fee;
}

bool isMoneyIn(Txn txn) => txn.isReceived || txn.kind == 'Cash in' || txn.kind == 'Card refund';

/// What the transaction did to the wallet, with its sign.
int walletChange(Txn txn) => isMoneyIn(txn) ? walletAmount(txn) : -walletAmount(txn);

/// The server writes "Electricity bill to Cairo Power for Phone number 0100...".
String _paidTo(String details) =>
    details.split(' to ').skip(1).join(' to ').split(' for ').first;

typedef TxnInfo = ({String title, String verb, String icon});

TxnInfo txnInfo(Txn txn) {
  final details = txn.details;
  return switch (txn.kind) {
    'Cash in' when details == 'Sahl ATM deposit' => (title: 'Sahl ATM', verb: 'Deposited', icon: 'atm'),
    'Cash in' when details.startsWith('Bank deposit') => (title: 'Bank', verb: 'Deposited', icon: 'deposit'),
    'Cash in' => (title: 'Agent', verb: 'Deposited', icon: 'deposit'),
    'Cash out' when details == 'Sahl ATM withdrawal' => (title: 'Sahl ATM', verb: 'Withdrawn', icon: 'atm'),
    'Cash out' => (title: 'Agent', verb: 'Withdrawn', icon: 'withdraw'),
    'Send money' => (
        title: txn.person?.name ?? 'Send money',
        verb: txn.isReceived ? 'Received' : 'Sent',
        icon: '',
      ),
    'Bill' => (title: _paidTo(details), verb: 'Paid', icon: 'bills'),
    'Tuition' => (title: _paidTo(details), verb: 'Paid', icon: 'tuition'),
    'Mobile recharge' => (title: 'Mobile credit', verb: 'Paid', icon: 'phone'),
    '24-hour card' => (title: '24-hour card', verb: 'Moved to card', icon: 'card'),
    'Card refund' => (title: '24-hour card', verb: 'Returned from card', icon: 'card'),
    _ => (title: txn.kind, verb: 'Paid', icon: 'history'),
  };
}
