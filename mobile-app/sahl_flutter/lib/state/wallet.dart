import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api/api.dart';
import '../api/api_client.dart';
import '../api/models.dart';
import '../util/dates.dart';
import '../util/money.dart';

const depositPollTime = Duration(seconds: 3);

/// The server data that more than one screen shows.
class WalletState extends ChangeNotifier {
  WalletState(this.api, {required this.onMessage});

  final Api api;
  final void Function(String text) onMessage;

  Profile? profile;
  List<Txn> transactions = [];
  List<DepositRequest> deposits = [];
  VirtualCard? card;
  FriendLists friends = const FriendLists();
  List<MoneyRequest> requests = [];
  String error = '';
  bool isLoaded = false;

  int _generation = 0; // answers that arrive after log out are dropped
  int _newest = 0; // a slow old answer must not replace a newer one
  bool _isForeground = true;
  Timer? _poll;
  Timer? _cardTimer;

  List<DepositRequest> get pendingDeposits => deposits.where((d) => d.isPending).toList();
  Set<int> get _pendingIds => {for (final deposit in pendingDeposits) deposit.id};

  Future<void> refreshAll() async {
    final generation = _generation;
    final mine = ++_newest;
    bool isOld() => generation != _generation || mine != _newest;
    try {
      final me = await api.me();
      final results = await Future.wait<Object?>([
        api.transactions(me.id),
        api.deposits(),
        api.card(),
        api.friends(),
        api.moneyRequests(),
      ]);
      if (isOld()) return;
      profile = me;
      transactions = results[0]! as List<Txn>;
      _takeDeposits(results[1]! as List<DepositRequest>);
      card = results[2] as VirtualCard?;
      friends = results[3]! as FriendLists;
      requests = results[4]! as List<MoneyRequest>;
      error = '';
      isLoaded = true;
      _watchCard();
      notifyListeners();
    } on ApiException catch (e) {
      if (isOld()) return;
      error = e.message;
      notifyListeners();
    }
  }

  Future<void> refreshProfile() async {
    final generation = _generation;
    try {
      final me = await api.me();
      if (generation != _generation) return;
      profile = me;
      notifyListeners();
    } on ApiException {
      // the screen that asked already shows its own error
    }
  }

  void setCard(VirtualCard value) {
    _newest++;
    card = value;
    _watchCard();
    notifyListeners();
  }

  void addDeposit(DepositRequest value) {
    _newest++;
    deposits = [value, ...deposits.where((d) => d.id != value.id)];
    _schedulePoll();
    notifyListeners();
  }

  set isForeground(bool value) {
    _isForeground = value;
    _schedulePoll();
  }

  void _takeDeposits(List<DepositRequest> next) {
    final waiting = _pendingIds;
    deposits = next;
    for (final deposit in next) {
      if (deposit.isPending || !waiting.contains(deposit.id)) continue;
      onMessage(deposit.status == 'approved'
          ? '${formatEgp(deposit.net)} was added to your wallet.'
          : 'The bank declined your deposit.');
    }
    _schedulePoll();
  }

  void _schedulePoll() {
    final isNeeded = _isForeground && deposits.any((d) => d.isPending);
    if (!isNeeded) {
      _poll?.cancel();
      _poll = null;
    } else {
      _poll ??= Timer(depositPollTime, _askAboutDeposits);
    }
  }

  Future<void> _askAboutDeposits() async {
    final generation = _generation;
    final asked = _newest;
    try {
      final next = await api.deposits();
      if (generation != _generation) return;
      // a full refresh that started later knows more than this answer
      if (asked == _newest) {
        final waiting = _pendingIds;
        _takeDeposits(next);
        notifyListeners();
        // by id: a new request can take the place of a decided one
        if (!_pendingIds.containsAll(waiting)) await refreshAll();
      }
    } on ApiException {
      // the next turn asks again
    }
    if (generation != _generation) return;
    _poll?.cancel();
    _poll = null;
    _schedulePoll();
  }

  /// Asks again when the 24 hours of the card end.
  void _watchCard() {
    _cardTimer?.cancel();
    final live = card;
    if (live == null || !live.isLive) return;
    final left = live.expiresAt.difference(now());
    _cardTimer = Timer(
        left > Duration.zero ? left + const Duration(milliseconds: 500) : const Duration(seconds: 5),
        refreshAll);
  }

  void clear() {
    _generation++;
    _poll?.cancel();
    _poll = null;
    _cardTimer?.cancel();
    profile = null;
    transactions = [];
    deposits = [];
    card = null;
    friends = const FriendLists();
    requests = [];
    error = '';
    isLoaded = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _poll?.cancel();
    _cardTimer?.cancel();
    super.dispose();
  }
}
