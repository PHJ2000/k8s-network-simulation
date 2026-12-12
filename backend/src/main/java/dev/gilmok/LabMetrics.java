package dev.gilmok;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;

import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicReference;

/** Fixed labels only. No scenario, identifier or user input is exported. */
@Component
final class LabMetrics {
    private final AtomicReference<Snapshot> last = new AtomicReference<>();
    private final Timer duration;
    private final Counter completed;

    record Snapshot(double timestamp, double[][] values) {}

    LabMetrics(MeterRegistry registry) {
        completed =
                Counter.builder("gilmok.runs")
                        .description("Completed policy comparisons")
                        .register(registry);
        duration =
                Timer.builder("gilmok.solve")
                        .description("Comparison wall time")
                        .register(registry);
        Gauge.builder(
                        "gilmok.last.timestamp.seconds",
                        last,
                        ref -> ref.get() == null ? 0 : ref.get().timestamp)
                .description("Completion time of latest simulation")
                .register(registry);
        for (var policy : Outcome.Strategy.values()) {
            gauge(
                    registry,
                    policy,
                    0,
                    "gilmok.last.drop.ratio",
                    "Dropped frames divided by offered frames");
            gauge(
                    registry,
                    policy,
                    1,
                    "gilmok.last.p95.seconds",
                    "95th percentile virtual waiting time of delivered frames");
            gauge(
                    registry,
                    policy,
                    2,
                    "gilmok.last.delivered.mbps",
                    "Mean simulated throughput in Mbit per second");
            gauge(
                    registry,
                    policy,
                    3,
                    "gilmok.last.backlog.frames",
                    "Frames waiting at the end of the simulation");
        }
    }

    private void gauge(
            MeterRegistry registry,
            Outcome.Strategy strategy,
            int index,
            String name,
            String text) {
        Gauge.builder(
                        name,
                        last,
                        ref -> {
                            Snapshot snapshot = ref.get();
                            return snapshot == null
                                    ? Double.NaN
                                    : snapshot.values[strategy.ordinal()][index];
                        })
                .tag("strategy", strategy.name())
                .description(text)
                .register(registry);
    }

    Outcome measure(Simulator model, Scenario input) {
        Outcome result = duration.record(() -> model.compare(input));
        double[][] values = new double[Outcome.Strategy.values().length][];
        for (var run : result.runs()) {
            var s = run.summary();
            values[run.strategy().ordinal()] =
                    new double[] {
                        s.offered() == 0 ? Double.NaN : (double) s.dropped() / s.offered(),
                        s.p95Ms() == null ? Double.NaN : s.p95Ms() / 1000.0,
                        (double) s.delivered() * Scenario.FRAME_BITS / input.seconds() / 1_000_000,
                        s.queued()
                    };
        }
        last.set(new Snapshot(System.currentTimeMillis() / 1000.0, values));
        completed.increment();
        return result;
    }
}
