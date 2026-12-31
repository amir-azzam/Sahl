import '../util/money.dart';

typedef Json = Map<String, dynamic>;

DateTime _time(Object? value) => DateTime.parse(value as String);
DateTime? _maybeTime(Object? value) => value == null ? null : _time(value);
List<Json> _list(Object? value) => ((value as List?) ?? const []).cast<Json>();

class Notice {
  Notice.fromJson(Json json)
      : id = json['id'] as String,
        level = json['level'] as String,
        title = json['title'] as String,
        text = json['text'] as String,
        shortTitle = (json['short_title'] ?? json['title']) as String,
        shortText = (json['short_text'] ?? json['text']) as String,
        action = ((json['actions'] as List?) ?? const []).isEmpty
            ? 'upload_id'
            : (json['actions'] as List).first as String;

  final String id, level, title, text, shortTitle, shortText, action;
}

class Profile {
  Profile.fromJson(Json json)
      : id = json['id'] as int,
        name = json['name'] as String,
        phone = json['phone'] as String,
        balance = toPiastres(json['balance'] as String?),
        credit = toPiastres(json['credit'] as String?),
        kycStatus = (json['kyc_status'] ?? 'unverified') as String,
        kycDeadline = json['kyc_deadline'] as String?,
        kycPaused = (json['kyc_paused'] ?? false) as bool,
        kycReviewNote = (json['kyc_review_note'] ?? '') as String,
        walletAccess = (json['wallet_access'] ?? 'withdraw_only') as String,
        simulatorsEnabled = (json['simulators_enabled'] ?? false) as bool,
        notifications = _list(json['notifications']).map(Notice.fromJson).toList();

  final int id;
  final String name, phone, kycStatus, kycReviewNote, walletAccess;
  final int balance, credit;
  final String? kycDeadline;
  final bool kycPaused, simulatorsEnabled;
  final List<Notice> notifications;

  bool get isLimited => walletAccess != 'full';
}

/// Another customer. The server hides part of the name of a stranger.
class Person {
  Person({required this.id, required this.name, required this.phone, this.relation = 'none'});

  Person.fromJson(Json json)
      : id = json['id'] as int,
        name = (json['name'] ?? '') as String,
        phone = (json['phone'] ?? '') as String,
        relation = (json['relation'] ?? 'none') as String;

  final int id;
  final String name, phone, relation;
}

class Txn {
  Txn({
    required this.id,
    required this.ref,
    required this.kind,
    required this.amount,
    required this.fee,
    required this.details,
    required this.time,
    this.isReceived = false,
    this.person,
  });

  factory Txn.fromJson(Json json, Map<int, Person> people, int myId) {
    final isReceived = json['receiver'] == myId;
    return Txn(
      id: json['id'] as int,
      ref: json['ref_id'] as String,
      kind: json['kind'] as String,
      amount: toPiastres(json['amount'] as String?),
      fee: toPiastres(json['fee'] as String?),
      details: (json['details'] ?? '') as String,
      time: _time(json['time']),
      isReceived: isReceived,
      person: people[json[isReceived ? 'customer' : 'receiver']],
    );
  }

  final int id, amount, fee;
  final String ref, kind, details;
  final DateTime time;
  final bool isReceived;
  final Person? person;
}

/// What a money action answers with.
class Receipt {
  Receipt.fromJson(Json json)
      : ref = json['ref_id'] as String,
        kind = json['kind'] as String,
        amount = toPiastres(json['amount'] as String?),
        fee = toPiastres(json['fee'] as String?),
        time = _time(json['time']);

  final String ref, kind;
  final int amount, fee;
  final DateTime time;
}

class CardPurchase {
  CardPurchase.fromJson(Json json)
      : id = json['id'] as int,
        shop = json['shop'] as String,
        amount = toPiastres(json['amount'] as String?),
        time = _time(json['time']);

  final int id, amount;
  final String shop;
  final DateTime time;
}

class VirtualCard {
  VirtualCard.fromJson(Json json)
      : id = json['id'] as int,
        status = json['status'] as String,
        limit = toPiastres(json['limit'] as String?),
        spent = toPiastres(json['spent'] as String?),
        left = toPiastres(json['left'] as String?),
        returned = toPiastres(json['returned'] as String?),
        last4 = json['last4'] as String,
        expiry = json['expiry'] as String,
        expiresAt = _time(json['expires_at']),
        endedAt = _maybeTime(json['ended_at']),
        purchases = _list(json['purchases']).map(CardPurchase.fromJson).toList();

  final int id, limit, spent, left, returned;
  final String status, last4, expiry;
  final DateTime expiresAt;
  final DateTime? endedAt;
  final List<CardPurchase> purchases;

  bool get isLive => status == 'active' || status == 'frozen';
  bool get isFrozen => status == 'frozen';
}

class CardSecrets {
  CardSecrets.fromJson(Json json)
      : number = json['number'] as String,
        expiry = json['expiry'] as String,
        cvv = json['cvv'] as String;

  final String number, expiry, cvv;
}

class MoneyRequest {
  MoneyRequest.fromJson(Json json)
      : id = json['id'] as int,
        person = Person.fromJson(json['person'] as Json),
        isMine = json['is_mine'] as bool,
        amount = toPiastres(json['amount'] as String?),
        note = (json['note'] ?? '') as String,
        status = json['status'] as String,
        time = _time(json['time']);

  final int id, amount;
  final Person person;
  final bool isMine;
  final String note, status;
  final DateTime time;

  bool get isWaiting => status == 'waiting';
}

class FriendLists {
  const FriendLists({
    this.friends = const [],
    this.received = const [],
    this.sent = const [],
    this.blocked = const [],
  });

  factory FriendLists.fromJson(Json json) {
    List<Person> read(String key) => _list(json[key]).map(Person.fromJson).toList();
    return FriendLists(
      friends: read('friends'),
      received: read('received'),
      sent: read('sent'),
      blocked: read('blocked'),
    );
  }

  final List<Person> friends, received, sent, blocked;
}

class SharedPayment {
  SharedPayment.fromJson(Json json)
      : ref = json['ref_id'] as String,
        amount = toPiastres(json['amount'] as String?),
        time = _time(json['time']),
        isReceived = json['is_received'] as bool;

  final String ref;
  final int amount;
  final DateTime time;
  final bool isReceived;
}

class FriendPage {
  FriendPage.fromJson(Json json)
      : person = Person.fromJson(json['person'] as Json),
        payments = _list(json['transactions']).map(SharedPayment.fromJson).toList(),
        requests = _list(json['requests']).map(MoneyRequest.fromJson).toList();

  final Person person;
  final List<SharedPayment> payments;
  final List<MoneyRequest> requests;
}

class KycSubmission {
  KycSubmission.fromJson(Json json)
      : id = json['id'] as int,
        status = json['status'] as String,
        fullLegalName = json['full_legal_name'] as String,
        last4 = json['national_id_last4'] as String,
        hasBack = (json['has_back'] ?? false) as bool,
        reviewNote = (json['review_note'] ?? '') as String;

  final int id;
  final String status, fullLegalName, last4, reviewNote;
  final bool hasBack;
}

class Kyc {
  Kyc.fromJson(Json json)
      : status = json['kyc_status'] as String,
        deadline = json['kyc_deadline'] as String?,
        isPaused = (json['kyc_paused'] ?? false) as bool,
        reviewNote = (json['kyc_review_note'] ?? '') as String,
        walletAccess = json['wallet_access'] as String,
        canSubmit = json['can_submit'] as bool,
        submission = json['submission'] == null
            ? null
            : KycSubmission.fromJson(json['submission'] as Json);

  final String status, reviewNote, walletAccess;
  final String? deadline;
  final bool isPaused, canSubmit;
  final KycSubmission? submission;
}

class DepositRequest {
  DepositRequest.fromJson(Json json)
      : id = json['id'] as int,
        amount = toPiastres(json['amount'] as String?),
        fee = toPiastres(json['fee'] as String?),
        net = toPiastres(json['net_amount'] as String?),
        status = json['status'] as String,
        ref = json['ref_id'] as String?,
        createdAt = _time(json['created_at']);

  final int id, amount, fee, net;
  final String status;
  final String? ref;
  final DateTime createdAt;

  bool get isPending => status == 'pending';
}

/// The bank accepted at once ([receipt]) or the request waits ([request]).
class DepositResult {
  DepositResult.fromJson(Json json)
      : receipt = json['deposit_status'] == 'approved' ? Receipt.fromJson(json) : null,
        request = json['deposit_status'] == 'approved'
            ? null
            : DepositRequest.fromJson(json['request'] as Json),
        detail = (json['detail'] ?? '') as String;

  final Receipt? receipt;
  final DepositRequest? request;
  final String detail;
}

class AtmRequest {
  AtmRequest.fromJson(Json json)
      : requestId = json['request_id'] as String,
        amount = toPiastres(json['amount'] as String?),
        fee = toPiastres(json['fee'] as String?),
        total = toPiastres(json['total'] as String?),
        expiresAt = _time(json['expires_at']);

  final String requestId;
  final int amount, fee, total;
  final DateTime expiresAt;
}

class Company {
  Company.fromJson(Json json)
      : id = json['id'] as int,
        name = json['name'] as String,
        category = json['category'] as String,
        idLabel = (json['id_label'] ?? 'Bill number') as String,
        usesPhone = json['uses_phone'] as bool;

  final int id;
  final String name, category, idLabel;
  final bool usesPhone;
}

class Institution {
  Institution.fromJson(Json json)
      : id = json['id'] as int,
        name = json['name'] as String,
        kind = json['kind'] as String;

  final int id;
  final String name, kind;
}

class Bill {
  Bill.fromJson(Json json)
      : amount = toPiastres(json['amount'] as String?),
        fee = toPiastres(json['fee'] as String?);

  final int amount, fee;
}
