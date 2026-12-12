package dev.gilmok;

import java.util.List;

/** All values describe a closed mathematical model. No address or endpoint is accepted. */
public record Scenario(
        int seconds,
        int seed,
        List<Source> sources,
        int capacityA,
        int capacityB,
        int bufferMs,
        int burstSource,
        int burstFrom,
        int burstUntil,
        int burstPercent,
        int affectedLink,
        int incidentFrom,
        int incidentUntil,
        int remainingPercent) {

    public static final int GROUPS = 4;
    public static final int ALL = GROUPS;
    public static final int TICKS = 10;
    public static final int TICK_MS = 100;
    public static final int FRAME_BITS = 10_000;

    public record Source(int nodes, int kbps) {
        public Source {
            range("그룹별 노드", nodes, 0, 256);
            range("노드당 수요", kbps, 0, 10_000);
        }
    }

    public Scenario {
        range("재생 시간", seconds, 30, 300);
        range("시드", seed, 1, 999_999);
        if (sources == null
                || sources.size() != GROUPS
                || sources.stream().anyMatch(s -> s == null)) {
            throw new IllegalArgumentException("가상 그룹 네 개가 필요합니다.");
        }
        sources = List.copyOf(sources);
        if (sources.stream().mapToInt(Source::nodes).sum() < 1) {
            throw new IllegalArgumentException("최소 한 개의 노드가 필요합니다.");
        }
        range("경로 A 용량", capacityA, 1, 1000);
        range("경로 B 용량", capacityB, 1, 1000);
        range("대기열 길이", bufferMs, 0, 2000);
        if (bufferMs % TICK_MS != 0) {
            throw new IllegalArgumentException("대기열은 100ms 간격으로 설정하세요.");
        }
        range("집중되는 그룹", burstSource, 0, ALL);
        range("집중 시작", burstFrom, 0, seconds - 1);
        range("집중 종료", burstUntil, burstFrom + 1, seconds);
        range("수요 배율", burstPercent, 100, 500);
        range("용량 변경 경로", affectedLink, 0, 1);
        range("용량 변경 시작", incidentFrom, 0, seconds - 1);
        range("용량 변경 종료", incidentUntil, incidentFrom + 1, seconds);
        range("유지할 용량", remainingPercent, 0, 100);
    }

    static void range(String name, int value, int low, int high) {
        if (value < low || value > high) {
            throw new IllegalArgumentException(name + " 값은 " + low + "~" + high + " 범위입니다.");
        }
    }

    public static Scenario example() {
        return new Scenario(
                90,
                41,
                List.of(
                        new Source(84, 540),
                        new Source(60, 360),
                        new Source(48, 420),
                        new Source(40, 450)),
                100,
                90,
                500,
                0,
                18,
                57,
                260,
                0,
                36,
                65,
                50);
    }
}
