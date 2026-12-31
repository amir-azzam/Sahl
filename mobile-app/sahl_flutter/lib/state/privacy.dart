import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../api/models.dart';

const secretsTime = Duration(seconds: 30);

/// What is on screen only while the customer asks for it.
class Privacy extends ChangeNotifier {
  bool isHidden = true;

  /// How many times money was hidden. A receipt that opened before the last time masks itself.
  int hides = 0;

  CardSecrets? secrets;
  int? secretsCardId;
  Timer? _timer;
  int _epoch = 0; // a card answer asked for before the last hide is dropped

  void showMoney() {
    isHidden = false;
    notifyListeners();
  }

  void hideMoney() {
    isHidden = true;
    hides++;
    notifyListeners();
  }

  /// Asks for the card details and shows them, unless they were hidden meanwhile:
  /// the customer left the Card page or the app, or logged out.
  Future<void> reveal(int cardId, Future<CardSecrets> Function() fetch) async {
    final asked = _epoch;
    final value = await fetch();
    if (asked == _epoch) _showSecrets(cardId, value);
  }

  void _showSecrets(int cardId, CardSecrets value) {
    _timer?.cancel();
    secrets = value;
    secretsCardId = cardId;
    _timer = Timer(secretsTime, hideSecrets);
    notifyListeners();
  }

  void hideSecrets() {
    _epoch++;
    _timer?.cancel();
    if (secrets == null) return;
    secrets = null;
    secretsCardId = null;
    notifyListeners();
  }

  /// After log out, and when the app leaves the screen.
  void hideAll() {
    hideSecrets();
    hideMoney();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
