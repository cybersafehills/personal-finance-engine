import { billingAvailable } from "./billing";

// Stores reject a plan screen that can't sell (Apple 2.1), so plans and prices
// stay out of the app until a billing provider is connected in billing.ts.
export const plansVisible = (): boolean => billingAvailable();
