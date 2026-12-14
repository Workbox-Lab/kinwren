// Test-only stand-in. react-native-svg and react-native-safe-area-context import this React Native
// internal, which is Flow source Node cannot read. The components that need it are native-only.
export default function codegenNativeComponent(name: string) {
  return name;
}
