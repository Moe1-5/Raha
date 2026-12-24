import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./portal/portal.css";
const BookingPage = lazy(() =>
  import("./portal/BookingPage").then((module) => ({
    default: module.BookingPage,
  })),
);
const AccountPage = lazy(() =>
  import("./portal/customer/AccountPage").then((module) => ({
    default: module.AccountPage,
  })),
);
const OperationsPage = lazy(() =>
  import("./portal/OperationsPage").then((module) => ({
    default: module.OperationsPage,
  })),
);
const path = window.location.pathname.replace(/\/$/, "");
const HotelsPage = lazy(() =>
  import("./portal/customer/HotelsPage").then((module) => ({
    default: module.HotelsPage,
  })),
);
const AuthPage = lazy(() =>
  import("./portal/shared/AuthPage").then((module) => ({
    default: module.AuthPage,
  })),
);
const PasswordRecoveryPage = lazy(() => import('./portal/customer/PasswordRecoveryPage').then(module => ({ default: module.PasswordRecoveryPage })));
const HotelCheckInPage = lazy(() => import('./portal/HotelCheckInPage').then(module => ({ default: module.HotelCheckInPage })));
import { SiteMediaProvider } from './portal/shared/site-media';
import { DevelopmentRibbon } from './components/DevelopmentRibbon';
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SiteMediaProvider>
    <DevelopmentRibbon/>
    <Suspense
      fallback={
        <div
          role="status"
          className="min-h-screen bg-porcelain p-8 text-center text-coffee"
        >
          رحلة الراحة · Loading…
        </div>
      }
    >
      {path === '/hotel/check-in' ? <HotelCheckInPage /> : path === "/checkout" ||
      path.startsWith("/hotels/") ||
      (path === "/book" &&
        new URLSearchParams(location.search).has("checkout")) ? (
        <BookingPage />
      ) : path === "/book" ? (
        <HotelsPage />
      ) : path === "/login" || path === "/register" ? (
        <AuthPage />
      ) : path === '/forgot-password' ? (
        <PasswordRecoveryPage />
      ) : path === "/account" ? (
        <AccountPage />
      ) : /^\/admin(?:\/(?:ar|en))?$/.test(path) ? (
        <OperationsPage role="admin" />
      ) : /^\/staff(?:\/(?:ar|en))?$/.test(path) ? (
        <OperationsPage role="hotel_staff" />
      ) : (
        <App />
      )}
    </Suspense>
    </SiteMediaProvider>
  </React.StrictMode>,
);
