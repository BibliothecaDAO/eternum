import english from "../words/locales/en.json";
import { message } from "../words/language";
import type { AspectId, IOrder } from "../types";
import { aspects } from "./aspects";

export const orders: IOrder[] = [
  {
    orderId: 0,
    aspect: null,
    get orderName() {
      return message("orders.orders.0.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.0.fullOrderName");
    },
    color: "#94a3b8",
  },
  {
    orderId: 1,
    aspect: 1,
    get orderName() {
      return message("orders.orders.1.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.1.fullOrderName");
    },
    color: "#EB544D",
  },
  {
    orderId: 2,
    aspect: 2,
    get orderName() {
      return message("orders.orders.2.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.2.fullOrderName");
    },
    color: "#8E35FF",
  },
  {
    orderId: 3,
    aspect: 3,
    get orderName() {
      return message("orders.orders.3.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.3.fullOrderName");
    },
    color: "#C74800",
  },
  {
    orderId: 4,
    aspect: 4,
    get orderName() {
      return message("orders.orders.4.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.4.fullOrderName");
    },
    color: "#D47230",
  },
  {
    orderId: 5,
    aspect: 4,
    get orderName() {
      return message("orders.orders.5.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.5.fullOrderName");
    },
    color: "#0020C6",
  },
  {
    orderId: 6,
    aspect: 3,
    get orderName() {
      return message("orders.orders.6.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.6.fullOrderName");
    },
    color: "#82005E",
  },
  {
    orderId: 7,
    aspect: 4,
    get orderName() {
      return message("orders.orders.7.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.7.fullOrderName");
    },
    color: "#00A2AA",
  },
  {
    orderId: 8,
    aspect: 4,
    get orderName() {
      return message("orders.orders.8.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.8.fullOrderName");
    },
    color: "#139757",
  },
  {
    orderId: 9,
    aspect: 1,
    get orderName() {
      return message("orders.orders.9.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.9.fullOrderName");
    },
    color: "#706DFF",
  },
  {
    orderId: 10,
    aspect: 2,
    get orderName() {
      return message("orders.orders.10.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.10.fullOrderName");
    },
    color: "#7DFFBA",
  },
  {
    orderId: 11,
    aspect: 2,
    get orderName() {
      return message("orders.orders.11.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.11.fullOrderName");
    },
    color: "#00C3A1",
  },
  {
    orderId: 12,
    aspect: 1,
    get orderName() {
      return message("orders.orders.12.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.12.fullOrderName");
    },
    color: "#F4B547",
  },
  {
    orderId: 13,
    aspect: 1,
    get orderName() {
      return message("orders.orders.13.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.13.fullOrderName");
    },
    color: "#EC68A8",
  },
  {
    orderId: 14,
    aspect: 3,
    get orderName() {
      return message("orders.orders.14.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.14.fullOrderName");
    },
    color: "#59A509",
  },
  {
    orderId: 15,
    aspect: 3,
    get orderName() {
      return message("orders.orders.15.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.15.fullOrderName");
    },
    color: "#89192D",
  },
  {
    orderId: 16,
    aspect: 2,
    get orderName() {
      return message("orders.orders.16.orderName");
    },
    get fullOrderName() {
      return message("orders.orders.16.fullOrderName");
    },
    color: "#1380FF",
  },
];

export const catalogOrder = (orderId: number): IOrder => {
  const order = orders.find((candidate) => candidate.orderId === orderId);
  if (!order) throw new Error(`Unknown Order ${orderId}`);
  return order;
};

export const orderAspect = (orderId: number): AspectId | null => catalogOrder(orderId).aspect;

export const ordersOfAspect = (aspect: AspectId): IOrder[] => orders.filter((order) => order.aspect === aspect);

/** An Aspect of the catalog by its id; an id outside the catalog is a fault, never a blank. */
const catalogAspect = (aspect: number) => {
  const named = aspects.find(({ id }) => id === aspect);
  if (!named) throw new Error(`Unknown Aspect ${aspect}`);
  return named;
};

/** An Aspect's name by its id; throws outside the catalog. */
export const aspectName = (aspect: number): string => catalogAspect(aspect).name;

/** A number read from elsewhere (a link, a row) as the catalog's Aspect; throws outside the catalog. */
export const catalogAspectId = (aspect: number): AspectId => catalogAspect(aspect).id;

export const aspectSlug = (aspect: number) =>
  english[`aspects.aspects.${catalogAspect(aspect).id - 1}.name` as keyof typeof english].toLowerCase();
export const orderSlug = (order: number) =>
  english[`orders.orders.${catalogOrder(order).orderId}.orderName` as keyof typeof english].toLowerCase();
