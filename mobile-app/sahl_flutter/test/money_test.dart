import 'package:flutter_test/flutter_test.dart';
import 'package:sahl_flutter/util/money.dart';
import 'package:sahl_flutter/util/phone.dart';
import 'package:sahl_flutter/widgets/charts.dart';

void main() {
  test('the chart ends show the nearest whole pound', () {
    expect(pounds(359449), '3,594');
    expect(pounds(359450), '3,595');
    expect(pounds(-359450), '−3,595');
    expect(pounds(-49), '0');
  });

  test('the 1% fee rounds half a piastre up', () {
    expect(feeOf(49), 0);
    expect(feeOf(50), 1);
    expect(feeOf(149), 1);
    expect(feeOf(150), 2);
  });

  test('mostWithFee fits, one piastre more does not, and at most 1 piastre stays', () {
    for (var b = 1; b <= 100000; b++) {
      final most = mostWithFee(b);
      final left = b - most - feeOf(most);
      if (left < 0 || (most + 1) + feeOf(most + 1) <= b || left != (b % 101 == 50 ? 1 : 0)) {
        fail('balance $b: most $most leaves $left');
      }
    }
    expect(mostWithFee(50), 49);
    expect(mostWithFee(1), 1);
  });

  test('money text has two decimals, commas and a no-break space', () {
    expect(formatEgp(50000), '500.00\u00a0EGP');
    expect(formatEgp(1245000), '12,450.00\u00a0EGP');
    expect(formatEgp(5), '0.05\u00a0EGP');
    expect(signedEgp(9900), '+99.00\u00a0EGP');
    expect(signedEgp(-10100), '−101.00\u00a0EGP');
  });

  test('server text becomes piastres and back', () {
    expect(toPiastres('350.00'), 35000);
    expect(toPiastres('0.5'), 50);
    expect(toPiastres('-101.00'), -10100);
    expect(toPiastres(null), 0);
    expect(piastresToApi(5), '0.05');
    expect(piastresToApi(123456), '1234.56');
  });

  test('readMoney refuses what is not money', () {
    for (final text in ['1e3', '1,5', '1.2.3', '0', '-5', '1.234', 'abc']) {
      final read = readMoney(text);
      expect(read.piastres, isNull, reason: text);
      expect(read.error, isNotNull, reason: text);
    }
    expect(readMoney('').error, isNull);
    expect(readMoney('12.').error, isNull);
    expect(readMoney('٥٠٠٫٥').piastres, 50050);
    expect(readMoney('49.99', min: 5000).error, contains('50.00'));
    expect(readMoney('5001', max: 500000).error, contains('5,000.00'));
  });

  test('phones are cleaned to 11 digits', () {
    expect(cleanPhone('+20 100 000 0112'), '01000000112');
    expect(cleanPhone('0020-100-000-0112'), '01000000112');
    expect(cleanPhone('٠١٠٠٠٠٠٠١١٢'), '01000000112');
    expect(phoneText('01000000001'), '010 0000 0001');
    expect(phoneError('01000000001', '01000000001'), 'This is your own number');
  });

  test('recharge gives 70%', () => expect(rechargeCredit(10000), 7000));
}
