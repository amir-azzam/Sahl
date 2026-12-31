import 'dart:typed_data';

import '../util/money.dart';
import 'api_client.dart';
import 'models.dart';

/// One method for each endpoint that the app uses.
class Api {
  Api(this.client);

  final ApiClient client;

  List<Json> _rows(Json data, String key) => ((data[key] as List?) ?? const []).cast<Json>();

  // account

  Future<void> register(String name, String phone, String pin) =>
      client.post('register/', {'name': name, 'phone': phone, 'pin': pin}, false, false);

  Future<String> login(String phone, String pin) async =>
      (await client.post('login/', {'phone': phone, 'pin': pin}, false, false))['token'] as String;

  Future<void> logout() => client.post('logout/');

  Future<Profile> me() async => Profile.fromJson(await client.get('me/'));

  Future<void> changePin(String oldPin, String newPin) =>
      client.post('me/pin/', {'old_pin': oldPin, 'new_pin': newPin});

  Future<void> deleteAccount(String pin) => client.post('me/delete/', {'pin': pin});

  /// The server gives 100 rows at most, so ask until the last page.
  Future<List<Txn>> transactions(int myId) async {
    final list = <Txn>[];
    var page = 1;
    var lastPage = 1;
    while (page <= lastPage) {
      final data = await client.get('transactions/?include[]=customer.*&include[]=receiver.*'
          '&sort[]=-time&per_page=100&page=$page');
      final people = {
        for (final row in _rows(data, 'customers')) row['id'] as int: Person.fromJson(row),
      };
      list.addAll(_rows(data, 'transactions').map((row) => Txn.fromJson(row, people, myId)));
      lastPage = (data['meta'] as Json)['total_pages'] as int;
      page += 1;
    }
    return list;
  }

  // money

  Future<DepositResult> cashIn(int amount) async => DepositResult.fromJson(
      await client.post('cash-in/', {'amount': piastresToApi(amount)}, true));

  Future<List<DepositRequest>> deposits() async =>
      _rows(await client.get('deposits/'), 'deposits').map(DepositRequest.fromJson).toList();

  Future<Receipt> _pay(String path, Json body) async =>
      Receipt.fromJson(await client.post(path, body, true));

  Future<Receipt> cashOut(int amount) => _pay('cash-out/', {'amount': piastresToApi(amount)});

  Future<Receipt> send(String phone, int amount) =>
      _pay('send/', {'receiver_phone': phone, 'amount': piastresToApi(amount)});

  Future<Receipt> recharge(int amount) => _pay('recharge/', {'amount': piastresToApi(amount)});

  Future<Receipt> payTuition(int institution, String studentId, int amount) => _pay('tuition/', {
        'institution': institution,
        'student_id': studentId,
        'amount': piastresToApi(amount),
      });

  Future<List<Institution>> institutions() async =>
      _rows(await client.get('institutions/?per_page=100'), 'institutions')
          .map(Institution.fromJson)
          .toList();

  Future<List<Company>> companies() async =>
      _rows(await client.get('companies/?per_page=100'), 'companies').map(Company.fromJson).toList();

  Json _billBody(Company company, String billId) =>
      {'company': company.id, if (!company.usesPhone) 'bill_id': billId};

  Future<Bill> checkBill(Company company, String billId) async =>
      Bill.fromJson(await client.post('check-bill/', _billBody(company, billId)));

  Future<Receipt> payBill(Company company, String billId) =>
      _pay('pay-bill/', _billBody(company, billId));

  // Sahl ATM

  Future<int> atmCash() async =>
      toPiastres((await client.get('simulator/atm/status/'))['available_cash'] as String);

  Future<AtmRequest> requestAtmCode(String phone, int amount) async =>
      AtmRequest.fromJson(await client.post(
          'simulator/atm/request-otp/', {'phone': phone, 'amount': piastresToApi(amount)}, false, false));

  Future<Receipt> atmWithdraw(String requestId, String code) async => Receipt.fromJson(await client
      .post('simulator/atm/withdraw/', {'request_id': requestId, 'code': code}, true, false));

  // 24-hour card

  VirtualCard? _card(Json data) =>
      data['card'] == null ? null : VirtualCard.fromJson(data['card'] as Json);

  Future<VirtualCard?> card() async => _card(await client.get('card/'));

  Future<VirtualCard> createCard(int limit, String pin) async =>
      _card(await client.post('card/', {'limit': piastresToApi(limit), 'pin': pin}, true))!;

  Future<CardSecrets> revealCard(String pin) async =>
      CardSecrets.fromJson(await client.post('card/reveal/', {'pin': pin}));

  Future<VirtualCard> setCardFrozen(bool isFrozen) async =>
      _card(await client.post(isFrozen ? 'card/freeze/' : 'card/unfreeze/'))!;

  Future<VirtualCard> endCard() async => _card(await client.post('card/end/'))!;

  Future<VirtualCard> buyWithCard(
          String number, String expiry, String cvv, String shop, int amount) async =>
      _card(await client.post('card/test-purchase/', {
        'number': number,
        'expiry': expiry,
        'cvv': cvv,
        'shop': shop,
        'amount': piastresToApi(amount),
      }, true))!;

  // people

  Future<Person> lookup(String phone) async =>
      Person.fromJson(await client.post('people/lookup/', {'phone': phone}));

  Future<FriendLists> friends() async => FriendLists.fromJson(await client.get('friends/'));

  Future<FriendPage> friendPage(int id) async => FriendPage.fromJson(await client.get('friends/$id/'));

  Future<void> addFriend(String phone) => client.post('friends/add/', {'phone': phone});

  /// [action] is accept, decline, cancel, remove, block or unblock.
  Future<String> friendAction(int id, String action) async =>
      (await client.post('friends/$id/$action/'))['detail'] as String;

  // money requests

  Future<List<MoneyRequest>> moneyRequests() async =>
      _rows(await client.get('money-requests/'), 'requests').map(MoneyRequest.fromJson).toList();

  Future<void> askForMoney(String phone, int amount, String note) => client
      .post('money-requests/', {'phone': phone, 'amount': piastresToApi(amount), 'note': note});

  Future<Receipt> payRequest(int id, String pin) => _pay('money-requests/$id/pay/', {'pin': pin});

  Future<void> closeRequest(int id, {required bool isMine}) =>
      client.post('money-requests/$id/${isMine ? 'cancel' : 'decline'}/');

  // National ID

  Future<Kyc> kyc() async => Kyc.fromJson(await client.get('kyc/'));

  Future<void> submitKyc(String number, String legalName, UploadFile front, UploadFile? back) =>
      client.upload(
        'kyc/submissions/',
        {'national_id_number': number, 'full_legal_name': legalName},
        {'front_image': front, 'back_image': ?back},
      );

  Future<Uint8List> kycPhoto(int submission, String side) =>
      client.bytes('kyc/submissions/$submission/file/$side/');
}
