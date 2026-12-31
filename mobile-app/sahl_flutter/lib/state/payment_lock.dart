import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';

const paymentBusyText = 'Your last payment is still being sent. Wait a moment.';

/// One submission at a time. It lives with the app, so a closed sheet or page
/// can't start the same payment again. The value is true while one is being sent.
class PaymentLock extends ValueNotifier<bool> {
  PaymentLock() : super(false);

  /// A PIN sheet is open.
  bool isAsking = false;

  Future<T> run<T>(Future<T> Function() submit) async {
    if (value) throw ApiException(paymentBusyText);
    value = true;
    try {
      return await submit();
    } finally {
      value = false;
    }
  }
}
