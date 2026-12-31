// The cardless Sahl ATM. The wallet website and the operator portal call the same paths.
// call(method, path, body) is the caller's own request function.
export function atmApi(call) {
  return {
    status: () => call("GET", "simulator/atm/status/"),
    requestCode: (phone, amount) => call("POST", "simulator/atm/request-otp/", { phone, amount }),
    withdraw: (requestId, code) => call("POST", "simulator/atm/withdraw/", { request_id: requestId, code }),
  };
}

// False on a server that has the pretend ATM switched off.
export const hasAtm = (profile) => Boolean(profile.simulators_enabled);
