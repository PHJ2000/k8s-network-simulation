package dev.gilmok;

import static dev.gilmok.Scenario.GROUPS;

final class Routing {
    private Routing() {}

    static int sum(int[] items) {
        int n = 0;
        for (int value : items) n += value;
        return n;
    }

    /** Largest-remainder apportionment with a rotated tie break, never creating a frame. */
    static int[] share(int[] source, int take, int turn) {
        int total = sum(source);
        if (take < 0 || take > total) throw new IllegalArgumentException("할당 범위 오류");
        if (take == total) return source.clone();
        int[] chosen = new int[GROUPS];
        if (take == 0) return chosen;
        int[] rest = new int[GROUPS];
        int left = take;
        for (int i = 0; i < GROUPS; i++) {
            long amount = (long) source[i] * take;
            chosen[i] = (int) (amount / total);
            rest[i] = (int) (amount % total);
            left -= chosen[i];
        }
        for (int k = 0; k < left; k++) {
            int best = turn % GROUPS;
            for (int i = 1; i < GROUPS; i++) {
                int next = (turn + i) % GROUPS;
                if (rest[next] > rest[best]) best = next;
            }
            chosen[best]++;
            rest[best] = -1;
        }
        return chosen;
    }

    static int[] minus(int[] all, int[] part) {
        int[] result = new int[GROUPS];
        for (int i = 0; i < GROUPS; i++) result[i] = all[i] - part[i];
        return result;
    }

    static int proportional(int n, int a, int b) {
        return (int) (((long) n * a + (a + b) / 2) / (a + b));
    }

    /**
     * Integer split of arrivals to equalize estimated queue completion time. If one link is
     * unavailable, send new arrivals to the running link only.
     */
    static int adaptive(int n, int a, int b, Link first, Link second) {
        if (a == 0) return 0;
        if (b == 0) return n;
        int target = proportional(n + first.queued + second.queued, a, b) - first.queued;
        int maxA = Math.min(n, first.free() + a);
        int minA = Math.max(0, n - second.free() - b);
        // When the offered volume exceeds both queues, fill both before discarding.
        return Math.max(Math.min(minA, maxA), Math.min(target, Math.max(minA, maxA)));
    }
}
