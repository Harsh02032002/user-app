import { Alert, AlertButton, Platform } from 'react-native';

/**
 * Alert.alert does nothing in a browser, so messages and questions would silently disappear
 * on the web version. Show them with the browser's own dialogs instead; phones are unaffected.
 */
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const cancel = buttons?.find((b) => b.style === 'cancel');
    const actions = (buttons ?? []).filter((b) => b !== cancel);
    if (!cancel && actions.length < 2) {
      window.alert(text);
      actions[0]?.onPress?.();
      return;
    }
    // A browser dialog only has OK and Cancel: OK runs the last (main) action
    const chosen = window.confirm(text) ? actions[actions.length - 1] : cancel;
    chosen?.onPress?.();
  };
}
