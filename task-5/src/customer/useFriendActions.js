import { useAction } from "../shared/useAction.js";
import * as api from "./api.js";
import { firstName } from "./helpers.js";

// The friend buttons on Home, Friends and the result page: call Django, say what happened,
// then load everything again.
export function useFriendActions(app) {
  const { run, isBusy, error } = useAction();

  const makeAction = (call, getMessage) => (person) =>
    run(async () => {
      const answer = await call(person);
      app.notify(getMessage(person, answer));
      app.refresh();
    });

  const areFriends = (person) => `You and ${firstName(person.name)} are friends`;

  return {
    isBusy,
    error,
    // When they already asked me, adding them makes us friends at once.
    add: makeAction(
      (person) => api.addFriend(person.phone),
      (person, added) => (added.relation === "friend" ? areFriends(added) : `Request sent to ${person.name}`),
    ),
    accept: makeAction((person) => api.acceptFriend(person.id), areFriends),
    decline: makeAction((person) => api.declineFriend(person.id), () => "Request declined. They are not told."),
    cancel: makeAction((person) => api.cancelFriend(person.id), () => "Request cancelled"),
    unblock: makeAction((person) => api.unblockPerson(person.id), () => "Unblocked. Send a request to be friends again."),
  };
}
