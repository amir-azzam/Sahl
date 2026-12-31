/// Money is whole piastres (1.00 EGP = 100), so the 1% fee is always exact.
library;

import 'phone.dart';

const biggestAmount = 999999999999; // the largest amount the server can save
const hiddenMoney = '••••••\u00a0EGP';

/// "350.00" or "-101.00" from the server.
int toPiastres(String? text) {
  if (text == null || text.isEmpty) return 0;
  final isNegative = text.startsWith('-');
  final parts = (isNegative ? text.substring(1) : text).split('.');
  final fraction = parts.length > 1 ? parts[1] : '';
  final value = int.parse(parts[0]) * 100 + int.parse(fraction.padRight(2, '0'));
  return isNegative ? -value : value;
}

String _cents(int value) => (value % 100).toString().padLeft(2, '0');

String piastresToApi(int value) => '${value ~/ 100}.${_cents(value)}';

/// The server rounds half a piastre up.
int feeOf(int value) => (value + 50) ~/ 100;

/// The biggest amount that still fits together with its fee.
int mostWithFee(int value) => (value * 100 + 49) ~/ 101;

String _grouped(int pounds) =>
    pounds.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+$)'), (_) => ',');

/// "12,450.00"
String amountText(int value) {
  final size = value.abs();
  return '${value < 0 ? '−' : ''}${_grouped(size ~/ 100)}.${_cents(size)}';
}

String formatEgp(int value) => '${amountText(value)}\u00a0EGP';

/// "+99.00 EGP" or "−101.00 EGP".
String signedEgp(int value) => value < 0 ? formatEgp(value) : '+${formatEgp(value)}';

/// Both fields are null while the text is empty or not finished, like "12.".
({int? piastres, String? error}) readMoney(String typed, {int min = 1, int max = biggestAmount}) {
  ({int? piastres, String? error}) bad(String message) => (piastres: null, error: message);
  final text = toLatinDigits(typed.trim()).replaceFirst('٫', '.');
  if (text.contains(',')) return bad('Use a dot and no commas, like 1500.50');
  if (text.isEmpty || RegExp(r'^\d+\.$').hasMatch(text)) return (piastres: null, error: null);
  if (!RegExp(r'^\d{1,10}(\.\d{1,2})?$').hasMatch(text)) {
    return bad('Use numbers only, like 250 or 99.50');
  }
  final value = toPiastres(text);
  if (value == 0) return bad('Enter an amount above zero');
  if (value < min) return bad('The smallest amount is ${formatEgp(min)}');
  if (value > max) return bad('The largest amount is ${formatEgp(max)}');
  return (piastres: value, error: null);
}

/// A recharge gives 70% as mobile credit.
int rechargeCredit(int value) => (value * 7 + 5) ~/ 10;
