import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { SceneManager } from "@/three/scene-manager";
import {
  TOUCH_POINTER_EVENT_TYPES,
  TouchGestureRecognizer,
  isTouchPointer,
  toTouchPointerSample,
  type TouchGesture,
  type TouchPointerSample,
} from "@/three/utils/touch-gesture-recognizer";
import * as THREE from "three";
import { SceneName } from "../types";
import type { TouchNavigation } from "./touch-camera-navigation";
import type { PreviewBuilding } from "./building-ghost";
import { CLICK_SLOP_PX } from "./map-click";

type ListenerTypes = "click" | "mousemove" | "mouseleave" | "contextmenu" | "dblclick" | "mousedown";
type InputCallback = (event: MouseEvent, raycaster: THREE.Raycaster) => void;

interface InputListener {
  callback: InputCallback;
  event: ListenerTypes;
  handler: (event: MouseEvent) => void;
}

export class InputManager {
  placement?: () => Pick<PreviewBuilding, "turn"> | null;
  private rightPress: { id: number; x: number; y: number; dragged: boolean } | null = null;
  private twist = 0;
  private listeners: InputListener[] = [];
  private isDragged = false;
  private currentDragListener: ((e: PointerEvent) => void) | null = null;
  private currentMouseUpListener: ((e: MouseEvent) => void) | null = null;
  private mouseDownHandler: (e: MouseEvent) => void;
  private surface: HTMLElement | null = null;
  private isActive = false;
  private isDestroyed = false;
  private latestMouseMoveEvent: MouseEvent | null = null;
  private mouseMoveFrameId: number | null = null;
  private mouseMoveFrameToken = 0;
  private readonly touchGestures: TouchGestureRecognizer;
  private readonly touchPointerHandler = (event: PointerEvent) => this.handleTouchPointerEvent(event);
  private latestTouchEvent: PointerEvent | null = null;
  private lastPointerWasTouch = false;
  private hudFinger: { layer: Element | null; down: TouchPointerSample } | null = null;
  private readonly onHudPointer = (event: PointerEvent) => {
    if (!isTouchPointer(event) || this.sceneManager.getCurrentScene() !== this.sceneName) return;
    if (event.type === "lostpointercapture") return;
    if (event.type === "pointerdown" && event.isPrimary) this.hudFinger = null;
    if (this.hudFinger?.down.pointerId === event.pointerId) {
      if (event.type === "pointermove") {
        this.hudFinger.down.x = event.clientX;
        this.hudFinger.down.y = event.clientY;
      } else {
        this.hudFinger = null;
      }
      return;
    }
    if (event.target === this.surface) return;
    if (this.capturedTouches.has(event.pointerId)) return this.handleTouchPointerEvent(event);
    if (event.type !== "pointerdown" || !(event.target instanceof Element)) return;
    const layer = event.target.closest("[data-game-layer]") ?? event.target;
    const overWindow = event.target.closest(
      '[data-kit-frame], [data-kit-sheet], [data-kit-modal], [role="dialog"], [role="alertdialog"], dialog[open]',
    );
    if (this.hudFinger || this.capturedTouches.size) {
      if (overWindow || this.hudFinger?.layer === null) this.resetTouchTracking();
      else this.handleTouchPointerEvent(event);
    } else {
      this.hudFinger = { layer: overWindow ? null : layer, down: toTouchPointerSample(event)! };
    }
  };
  private readonly preventPinchClick = (event: TouchEvent) => {
    if (this.capturedTouches.size >= 2 && event.cancelable) event.preventDefault();
  };
  private readonly capturedTouches = new Set<number>();
  private readonly cancelTouchGesture = () => this.resetTouchTracking();
  /**
   * The recognizer owns touch, so the browser's click after a touch must not exist: it lands on whatever now lies
   * under the finger, and closed the sheet the tap had just opened. Cancelling touchend is the one way every
   * browser withholds it.
   */
  private readonly withholdNativeClick = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  private readonly handleVisibilityChange = () => {
    if (document.hidden) this.resetTouchTracking();
  };

  constructor(
    private sceneName: SceneName,
    private sceneManager: SceneManager,
    private raycaster: THREE.Raycaster,
    private mouse: THREE.Vector2,
    private camera: THREE.Camera,
    private readonly touchNavigation?: TouchNavigation,
  ) {
    this.mouseDownHandler = this.handleMouseDown.bind(this);
    this.touchGestures = new TouchGestureRecognizer((gesture) => this.dispatchTouchGesture(gesture));
  }

  setSurface(surface: HTMLElement): void {
    if (this.surface === surface) {
      return;
    }

    if (this.isActive) {
      this.pauseListeners();
    }

    this.surface = surface;

    if (this.isActive) {
      this.restartListeners();
    }
  }

  activate(): void {
    if (this.isDestroyed || this.isActive) {
      return;
    }

    this.isActive = true;
    this.restartListeners();
  }

  deactivate(): void {
    if (!this.isActive) {
      return;
    }

    this.pauseListeners();
    this.cleanupDragListeners();
    this.isActive = false;
  }

  addListener(event: ListenerTypes, callback: InputCallback): void {
    const handler = (e: MouseEvent) => {
      if (this.sceneManager.getCurrentScene() !== this.sceneName) {
        return;
      }

      if (event === "contextmenu" && this.placement?.()) {
        e.preventDefault();
        return;
      }
      if (this.lastPointerWasTouch) {
        this.suppressNativeMouseEventAfterTouch(event, e);
        return;
      }

      if (event === "mousemove") {
        this.queueMouseMove(e);
        return;
      }

      this.processImmediateEvent(event, e, callback);
    };
    this.listeners.push({ callback, event, handler });
    if (this.isActive && this.surface) {
      this.surface.addEventListener(event, handler);
    }
  }

  private processImmediateEvent(event: ListenerTypes, mouseEvent: MouseEvent, callback: InputCallback): void {
    if (event === "contextmenu") {
      mouseEvent.preventDefault();
    }
    // The pointer left the surface: a move still queued for the next frame would bring the hover back.
    if (event === "mouseleave") {
      this.cancelPendingMouseMove();
    }

    this.updatePointerRaycaster(mouseEvent);

    if (event === "click" && this.isDragged) {
      this.isDragged = false;
      return;
    }

    callback(mouseEvent, this.raycaster);
  }

  private queueMouseMove(mouseEvent: MouseEvent): void {
    this.latestMouseMoveEvent = mouseEvent;
    if (this.mouseMoveFrameId !== null) {
      return;
    }

    const frameToken = ++this.mouseMoveFrameToken;
    this.mouseMoveFrameId = window.requestAnimationFrame(() => {
      if (frameToken !== this.mouseMoveFrameToken) {
        return;
      }
      this.mouseMoveFrameId = null;
      this.processPendingMouseMove();
    });
  }

  private processPendingMouseMove(): void {
    const mouseEvent = this.latestMouseMoveEvent;
    this.latestMouseMoveEvent = null;

    if (!mouseEvent || !this.isActive || this.isDestroyed) {
      return;
    }
    if (this.sceneManager.getCurrentScene() !== this.sceneName) {
      return;
    }

    this.updatePointerRaycaster(mouseEvent);
    this.listeners.forEach((listener) => {
      if (listener.event === "mousemove") {
        listener.callback(mouseEvent, this.raycaster);
      }
    });
  }

  private updatePointerRaycaster(mouseEvent: MouseEvent): void {
    const bounds = this.surface?.getBoundingClientRect();
    const width = bounds?.width || window.innerWidth;
    const height = bounds?.height || window.innerHeight;
    const left = bounds?.left || 0;
    const top = bounds?.top || 0;

    this.mouse.x = ((mouseEvent.clientX - left) / width) * 2 - 1;
    this.mouse.y = -((mouseEvent.clientY - top) / height) * 2 + 1;
    this.raycaster.setFromCamera(this.mouse, this.camera);
  }

  private cancelPendingMouseMove(): void {
    this.mouseMoveFrameToken += 1;
    if (this.mouseMoveFrameId !== null) {
      window.cancelAnimationFrame(this.mouseMoveFrameId);
      this.mouseMoveFrameId = null;
    }
    this.latestMouseMoveEvent = null;
  }

  restartListeners(): void {
    if (!this.surface) {
      return;
    }

    window.addEventListener("blur", this.cancelTouchGesture);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    this.surface.addEventListener("mousedown", this.mouseDownHandler);
    for (const listener of this.listeners) {
      this.surface.addEventListener(listener.event, listener.handler);
    }
    for (const pointerEventType of TOUCH_POINTER_EVENT_TYPES) {
      this.surface.addEventListener(pointerEventType, this.touchPointerHandler, { capture: true, passive: false });
    }
    if (this.touchNavigation) {
      for (const type of TOUCH_POINTER_EVENT_TYPES) document.addEventListener(type, this.onHudPointer, true);
      document.addEventListener("touchstart", this.preventPinchClick, { capture: true, passive: false });
    }
    this.surface.addEventListener("touchend", this.withholdNativeClick, { passive: false });
  }

  pauseListeners(): void {
    this.cancelPendingMouseMove();
    this.resetTouchTracking();
    window.removeEventListener("blur", this.cancelTouchGesture);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    if (this.surface) {
      this.surface.removeEventListener("mousedown", this.mouseDownHandler);
    }

    for (const listener of this.listeners) {
      this.surface?.removeEventListener(listener.event, listener.handler);
    }
    for (const pointerEventType of TOUCH_POINTER_EVENT_TYPES) {
      this.surface?.removeEventListener(pointerEventType, this.touchPointerHandler, true);
    }
    for (const type of TOUCH_POINTER_EVENT_TYPES) document.removeEventListener(type, this.onHudPointer, true);
    document.removeEventListener("touchstart", this.preventPinchClick, true);
    this.surface?.removeEventListener("touchend", this.withholdNativeClick);
  }

  private handleRightDrag(event: PointerEvent) {
    if (
      event.type === "pointerdown" &&
      event.button === 2 &&
      this.sceneManager.getCurrentScene() === this.sceneName &&
      this.placement?.()
    ) {
      this.rightPress = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
      this.surface?.setPointerCapture?.(event.pointerId);
    }
    const start = this.rightPress;
    if (!start || start.id !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "pointermove" || event.type === "pointerup") {
      const dx = event.clientX - start.x;
      if (Math.hypot(dx, event.clientY - start.y) > CLICK_SLOP_PX) start.dragged = true;
      const stepPixels = 60;
      const steps = Math.round(dx / stepPixels);
      if (steps) {
        this.placement?.()?.turn?.(steps);
        start.x += steps * stepPixels;
      }
      if (event.type === "pointerup" && !start.dragged && this.placement?.())
        this.dispatchToListeners("contextmenu", event);
    }
    if (event.type !== "pointerdown" && event.type !== "pointermove") this.rightPress = null;
  }

  private takeHudFinger(): void {
    const held = this.hudFinger;
    if (!held?.layer) return;
    this.hudFinger = null;
    const { pointerId } = held.down;
    held.layer.dispatchEvent(new PointerEvent("pointercancel", { pointerId, pointerType: "touch", bubbles: true }));
    this.surface?.setPointerCapture?.(pointerId);
    this.capturedTouches.add(pointerId);
    this.latestTouchEvent = null;
    this.touchGestures.feed(held.down);
  }

  private handleTouchPointerEvent(event: PointerEvent): void {
    const sample = toTouchPointerSample(event);
    if (!sample) {
      if (event.type === "pointerdown") this.resetTouchTracking();
      this.lastPointerWasTouch = false;
      this.handleRightDrag(event);
      return;
    }

    // Capture phase owns touch before MapControls' bubble listeners can track it.
    event.stopImmediatePropagation();
    if (this.sceneManager.getCurrentScene() !== this.sceneName) {
      this.resetTouchTracking();
      return;
    }
    if (sample.kind === "cancel" && !this.capturedTouches.has(event.pointerId)) return;

    if (sample.kind === "down") {
      if (this.hudFinger?.layer === null) return;
      this.takeHudFinger();
      // No compatibility mousedown/mousemove/mouseup for touch: the recognizer owns touch input.
      event.preventDefault();
      this.latestTouchEvent = event;
      if (!this.lastPointerWasTouch) this.dispatchTouchAs("mouseleave", event.clientX, event.clientY, 0);
      this.lastPointerWasTouch = true;
      this.isDragged = false;
      this.capturedTouches.add(event.pointerId);
      this.surface?.setPointerCapture?.(event.pointerId);
    }

    this.latestTouchEvent = event;
    this.touchGestures.feed(sample);
    if (sample.kind === "up") this.releaseTouchPointer(event.pointerId);
    if (sample.kind === "cancel") this.resetTouchTracking();
  }

  /** Browsers still fire click (and, on Android, contextmenu) after a touch; the recognizer already handled it. */
  private suppressNativeMouseEventAfterTouch(event: ListenerTypes, mouseEvent: MouseEvent): void {
    if (event === "contextmenu") {
      mouseEvent.preventDefault();
    }
  }

  private dispatchTouchGesture(gesture: TouchGesture): void {
    if (gesture.kind === "start") {
      this.touchNavigation?.begin();
      const touchEvent = this.latestTouchEvent;
      if (touchEvent) this.dispatchTouchAs("mousedown", touchEvent.clientX, touchEvent.clientY, 1);
      return;
    }
    if (gesture.kind === "end") {
      this.twist = 0;
      this.touchNavigation?.end();
      return;
    }
    if (gesture.kind === "pan" || gesture.kind === "pinch") {
      const placement = this.placement?.();
      if (gesture.kind === "pinch" && placement) {
        this.twist += gesture.twist;
        const stepAngle = Math.PI / 3;
        const steps = Math.round(this.twist / stepAngle);
        if (steps) {
          this.twist -= steps * stepAngle;
          placement.turn?.(steps);
        }
        return;
      }
      if (this.surface) this.touchNavigation?.move(gesture, this.surface);
      if (gesture.kind === "pan") this.dispatchTouchAs("mousemove", gesture.x, gesture.y, 1);
      return;
    }
    // A double tap is a touch's double-click: the map answers both in one place (onHexagonDoubleClick).
    const listenerType = gesture.kind === "tap" ? "click" : gesture.kind === "double-tap" ? "dblclick" : "contextmenu";
    this.dispatchTouchAs(listenerType, gesture.x, gesture.y, 0);
  }

  private dispatchTouchAs(listenerType: ListenerTypes, clientX: number, clientY: number, buttons: number): void {
    const touchEvent = this.latestTouchEvent;
    if (!touchEvent || !this.isActive || this.isDestroyed) {
      return;
    }
    if (this.sceneManager.getCurrentScene() !== this.sceneName) {
      return;
    }

    const gestureEvent = new PointerEvent(listenerType, {
      clientX,
      clientY,
      buttons,
      pointerId: touchEvent.pointerId,
      pointerType: "touch",
      altKey: touchEvent.altKey,
      ctrlKey: touchEvent.ctrlKey,
      metaKey: touchEvent.metaKey,
      shiftKey: touchEvent.shiftKey,
      cancelable: true,
    });
    this.dispatchToListeners(listenerType, gestureEvent);
  }

  private dispatchToListeners(listenerType: ListenerTypes, gestureEvent: MouseEvent) {
    for (const listener of this.listeners) {
      if (listener.event === listenerType) {
        this.processImmediateEvent(listenerType, gestureEvent, listener.callback);
      }
    }
  }

  private resetTouchTracking(): void {
    this.hudFinger = null;
    this.rightPress = null;
    this.touchGestures.reset();
    this.latestTouchEvent = null;
    for (const pointerId of this.capturedTouches) this.releaseTouchPointer(pointerId);
  }

  private releaseTouchPointer(pointerId: number): void {
    this.capturedTouches.delete(pointerId);
    if (this.surface?.hasPointerCapture?.(pointerId)) this.surface.releasePointerCapture(pointerId);
  }

  private handleMouseDown(e: MouseEvent): void {
    // Clean up any existing drag listeners to prevent race conditions
    this.cleanupDragListeners();

    const mouseX = e.clientX;
    const mouseY = e.clientY;
    this.isDragged = false;

    // Seen first, in the window's capture phase: a move inside the slop never reaches the map controls.
    this.currentDragListener = (e: PointerEvent) => {
      if (isTouchPointer(e)) return;
      if (Math.hypot(mouseX - e.clientX, mouseY - e.clientY) <= CLICK_SLOP_PX) {
        e.stopImmediatePropagation();
        return;
      }
      this.isDragged = true;
      useTooltipStore.getState().setTooltip(null);
      this.cleanupDragListeners();
    };

    this.currentMouseUpListener = () => {
      this.cleanupDragListeners();
    };

    window.addEventListener("pointermove", this.currentDragListener, { capture: true });
    window.addEventListener("mouseup", this.currentMouseUpListener, { once: true });
  }

  private cleanupDragListeners(): void {
    if (this.currentDragListener) {
      window.removeEventListener("pointermove", this.currentDragListener, { capture: true });
      this.currentDragListener = null;
    }
    if (this.currentMouseUpListener) {
      window.removeEventListener("mouseup", this.currentMouseUpListener);
      this.currentMouseUpListener = null;
    }
  }

  public destroy(): void {
    if (this.isDestroyed) {
      console.warn("InputManager already destroyed, skipping cleanup");
      return;
    }
    this.isDestroyed = true;

    this.pauseListeners();
    this.isActive = false;

    // Clean up any active drag listeners
    this.cleanupDragListeners();

    this.listeners = [];
    this.surface = null;
  }
}
