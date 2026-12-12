package dev.gilmok;

import static dev.gilmok.Scenario.*;

import java.util.ArrayDeque;
import java.util.Deque;

/** FIFO by tick. Arrivals in the same tick share space and service proportionally. */
final class Link {
    private record Batch(int tick, int[] groups) {}

    private final Deque<Batch> line = new ArrayDeque<>();
    private final int size;
    private int offered;
    private int delivered;
    private int dropped;
    private int offeredCapacity;
    int queued;

    Link(int nominalMbps, int bufferMs) {
        size = nominalMbps * bufferMs / (FRAME_BITS / 1000);
    }

    int free() {
        return size - queued;
    }

    void advance(int tick, int[] arrivals, int slots, Accounting totals) {
        int volume = Routing.sum(arrivals);
        int admitted = Math.min(volume, free() + slots);
        offeredCapacity += slots;
        offered += volume;
        dropped += volume - admitted;
        if (admitted > 0) {
            int[] part = Routing.share(arrivals, admitted, tick);
            line.addLast(new Batch(tick, part));
            queued += admitted;
            for (int i = 0; i < GROUPS; i++) totals.discarded[i] += arrivals[i] - part[i];
        } else {
            for (int i = 0; i < GROUPS; i++) totals.discarded[i] += arrivals[i];
        }
        while (slots > 0 && !line.isEmpty()) {
            Batch head = line.removeFirst();
            int volumeAtHead = Routing.sum(head.groups);
            int n = Math.min(slots, volumeAtHead);
            if (n == volumeAtHead) totals.accepted(head.groups, tick - head.tick);
            else {
                int[] taken = Routing.share(head.groups, n, tick);
                totals.accepted(taken, tick - head.tick);
                line.addFirst(new Batch(head.tick, Routing.minus(head.groups, taken)));
            }
            queued -= n;
            delivered += n;
            slots -= n;
        }
    }

    Outcome.Route snapshot() {
        Outcome.Route row =
                new Outcome.Route(offeredCapacity, offered, delivered, dropped, queued, free());
        offeredCapacity = offered = delivered = dropped = 0;
        return row;
    }

    void appendRemainder(int[] result) {
        for (Batch batch : line) {
            for (int i = 0; i < GROUPS; i++) result[i] += batch.groups[i];
        }
    }
}
