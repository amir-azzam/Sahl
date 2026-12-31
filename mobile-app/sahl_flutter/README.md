# Sahl for Android

The Sahl wallet app, written in Flutter. It talks to the Django API in `task-3/`.

## Run

The API address comes from `API_URL`. `10.0.2.2` is the PC as seen from the emulator.
Without `API_URL` the app calls port 8000. You can also change the address on the login page.

```sh
flutter run --dart-define=API_URL=http://10.0.2.2:8012
flutter build apk --debug --dart-define=API_URL=http://10.0.2.2:8012
```

Plain HTTP works in debug and profile builds only.

## Check

```sh
flutter analyze
flutter test
```

The full journey runs on an emulator against a real API with `SIMULATORS_ENABLED=1`.
It adds two customers and changes the bank setting, so use a test database.

```sh
flutter test integration_test/flow_test.dart -d emulator-5580 \
  --dart-define=API_URL=http://10.0.2.2:8012 \
  --dart-define=STAFF_USER=<admin> --dart-define=STAFF_PASSWORD=<password>
```

The debug build has "Use a sample ID" on the National ID page, because an emulator has no photos.
