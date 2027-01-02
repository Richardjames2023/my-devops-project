export {};

type GoogleMapsApi = {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => {
    setCenter: (center: { lat: number; lng: number }) => void;
  };
  Marker: new (options: Record<string, unknown>) => {
    setPosition: (position: { lat: number; lng: number }) => void;
  };
};

type GoogleIdentityApi = {
  accounts: {
    id: {
      initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
      renderButton: (parent: HTMLElement, options: {
        theme?: "outline" | "filled_blue" | "filled_black";
        size?: "large" | "medium" | "small";
        text?: "signin_with" | "signup_with" | "continue_with" | "signin";
        shape?: "rectangular" | "pill" | "circle" | "square";
        width?: number;
      }) => void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleIdentityApi & { maps?: GoogleMapsApi };
  }
}
