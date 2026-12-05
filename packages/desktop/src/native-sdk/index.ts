// Native SDK (https://native-sdk.dev) stand-ins for the Shipvo desktop simulator. See README.md and STUDY.md.
//
//   shape A (a web frontend in a webview): installNativeSdkBridge(window, { host })   puts `window.zero` on the page
//   shape B (TypeScript core + markup):    mountNativeApp(element, { core, markup })  runs the app in the browser
export { installNativeSdkBridge, BridgeError, type BridgeDeps, type BridgeManifest, type BridgeMock, type NativeSdkBridge } from "./bridge.ts";
export { mountNativeApp, type CoreModule, type DispatchError, type MountOptions, type NativeApp, type NativeManifest, type Msg } from "./runtime.ts";
export { parseMarkup, attrOf, type MarkupDocument, type MarkupError, type MElement, type MNode, type MText, type MAttr } from "./markup.ts";
export { loadMarkup, buildView, type VNode, type ViewIssue, type MsgRef, type LoadedMarkup } from "./view.ts";
export { parseExpr, evalExpr, interpolate, splitInterpolation, display, ExprError, FUNCTIONS, type Expr, type ExprContext } from "./expr.ts";
export { Cmd, Sub, utf8Bytes, asciiBytes, bytesToString, windowDescriptor, applyTextInputEvent, type CmdData, type SubData } from "./core-shim.ts";
export { createEffects, fakeClock, realClock, makeMsg, deriveMsgFields, deriveMsgShapes, type Clock, type Effects, type EffectEnv, type MsgFields } from "./effects.ts";
export { SUPPORTED_TAGS, isSupportedTag, ROLES, patch, render, type Rt } from "./components.ts";
export { stylesheet, tokensFor, cssVariables, fontStack, colorVar, radiusVar, COLOR_TOKEN_NAMES, RADIUS_NAMES, type Tokens, type ThemeOptions, type ThemePack } from "./theme.ts";
export { ICONS, KNOWN_ICONS, iconSvg } from "./icons.ts";
export { snapshotText, nameOf, type SnapshotInput } from "./snapshot.ts";
export { registerNativeSdkMocks, clearNativeSdkMocks, lookupNativeSdkMock, type NativeSdkMock } from "./mocks.ts";
