// Off for this build. Whether build 3 always leaves something in app storage could not be
// confirmed, and a wrong answer would sign out people who only updated. Turn it on once an update
// from build 3 while signed in has been tried on a real iPhone.
export const CLEAR_LEFTOVER_AFTER_REINSTALL: boolean = false;
