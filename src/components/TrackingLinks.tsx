import { trackingUrl } from "@/lib/utils";
import type { OrderBox } from "./OrdersClient";

/** One link per parcel. Units shipped together share a tracking number, which is shown once. */
export function TrackingLinks({ boxes, showCarrier }: { boxes: OrderBox[]; showCarrier?: boolean }) {
  const parcels = boxes.filter((b, i) => b.trackingNumber && boxes.findIndex((x) => x.trackingNumber === b.trackingNumber) === i);
  if (parcels.length === 0) return <>—</>;
  return (
    <>
      {parcels.map((b) => (
        <span key={b.id} className="block">
          <a href={trackingUrl(b.trackingNumber!)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">
            {b.trackingNumber}
          </a>
          {showCarrier && b.carrier ? ` (${b.carrier})` : ""}
        </span>
      ))}
    </>
  );
}
