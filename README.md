# 길목 Gilmok 1.0

가상 노드가 두 경로를 공유할 때 **어느 그룹에서 얼마나 오래 기다리고, 언제부터 프레임이 버려질까?** 같은 수요를 세 정책으로 나눠 보며 용량과 대기열이 결과를 어떻게 바꾸는지 살펴보는 실험실입니다. 설치한 컴퓨터에서 계산과 시각화를 모두 처리할 수 있습니다.

![행사 시간대 집중 예제의 경로도, 세 정책의 폐기율과 시간 그래프](docs/compare.png)

## 바로 시작하기

실행 파일 묶음은 압축을 풀고 `Gilmok` 폴더에서 아래 명령을 실행하세요. Java 17 이상이 필요합니다. 소스에서 시작하면 먼저 JDK 17 이상과 Maven 3.9로 `mvn -f backend/pom.xml clean verify`를 실행해 JAR을 만드세요. [Spring Boot 실행 환경](https://docs.spring.io/spring-boot/system-requirements.html)

```sh
java -jar backend/target/gilmok-1.0.0.jar
```

[이 컴퓨터에서 길목 열기](http://127.0.0.1:8827/) · 서버 종료는 Ctrl+C입니다. 포트를 변경하려면 위 명령 끝에 `--server.port=8828`을 붙이세요. JavaScript가 켜진 최신 브라우저를 사용하세요. 앱을 사용하는 데 계정, Node.js, 데이터베이스 또는 클라우드가 필요하지 않습니다.

1. **행사 시간대 집중**을 열면 폐기량이 가장 큰 초에 맞춰 재생이 멈춰 있습니다. 정책 카드를 눌러 같은 초의 경로 A·B와 대기열을 비교합니다.
2. **한쪽 경로 중단**에서 25~48초 사이로 이동합니다. 세 정책의 P95가 모두 0ms여도 최장 대기를 보면 고정 경로에 오래 남은 프레임을 찾을 수 있습니다.
3. **실험 설정**에서 대기열을 0ms로 줄이거나 그룹별 노드 수를 바꾸고 다시 계산합니다. 1·2·4·8배 재생, 슬라이더 방향키와 초 단위 이동을 지원합니다.
4. **결과 저장**에서 다시 편집할 JSON, 누적 통계와 초별 경로 CSV 또는 A4 보고서를 선택합니다. 설정 파일을 불러오면 숫자를 검토하고 실행해야 새 결과가 반영됩니다. 다른 실험으로 넘어가기 전에 필요한 설정을 저장하세요.

기본 예제는 같은 시드 41로 90초에 1,228,922프레임을 만듭니다.

| 정책 | 폐기 프레임 | 폐기율 | 평균 처리량 |
|---|---:|---:|---:|
| 고정 경로 | 267,403 | 21.76% | 106.84 Mbps |
| 용량 비례 | 90,710 | 7.38% | 126.47 Mbps |
| 대기열 반영 | 69,640 | 5.67% | 128.81 Mbps |

이 수치는 기본 가상 조건에서만 해당합니다. 실제 장비나 스위치를 제어하지 않으며 외부로 시험용 트래픽을 보내지 않습니다. Kubernetes는 실험실 웹 서버를 호스팅하는 용도입니다. 계산식, 입력 범위와 CSV 해석은 [모델과 API](docs/model.md)에 정리했습니다.

## Docker와 관측 도구

Docker Compose에서 실행할 때도 빌드한 JAR이 필요합니다. 앱만 쓰려면 `docker compose up -d --build`로 실행하고 `docker compose down`으로 종료합니다. 기본 포트가 사용 중이면 `GILMOK_PORT`를 변경하세요. 서비스는 컨테이너 안에서 일반 사용자로 실행되며 호스트에서는 루프백 주소에만 연결됩니다.

추가로 Prometheus와 Grafana를 보려면 아래 예처럼 시작합니다. Linux 셸, OpenSSL 및 Docker Compose 환경을 기준으로 합니다. 빈 임시 디렉터리는 현재 사용자만 접근할 수 있고, 내부 비밀번호 파일은 컨테이너의 Grafana 계정도 읽을 수 있게 마운트합니다. 개인 비밀번호나 다른 시스템의 인증 정보는 사용하지 마세요.

```sh
KEY_DIR="$(mktemp -d)"
export GILMOK_ADMIN_FILE="$KEY_DIR/grafana.key"
openssl rand -hex 24 > "$GILMOK_ADMIN_FILE"
chmod 0444 "$GILMOK_ADMIN_FILE"
docker compose -f compose.yaml -f compose.monitoring.yaml up -d --build
docker compose -f compose.yaml -f compose.monitoring.yaml ps
```

길목을 한 번 열어 비교를 마치고 약 5초 후 [Grafana](http://127.0.0.1:3000/)에서 `admin` 계정과 임시 파일 안의 비밀번호로 로그인합니다. 홈 대시보드의 **수집 상태**가 1이면 수집 중입니다. [Prometheus](http://127.0.0.1:9090/)에서 `gilmok_runs_total`로 계산 횟수를 확인할 수도 있습니다. 포트는 각각 `GRAFANA_PORT`와 `PROMETHEUS_PORT`로 설정합니다.

- 실제 시계 기준 5초마다 가장 최근에 완료한 비교 값만 수집합니다. 그래프의 가로축은 수집 시각입니다. 실험 내 가상 시간에 따른 변화는 길목에서 확인하세요. 수집 사이에 여러 번 계산하면 중간 결과 그래프는 남지 않을 수 있습니다.
- 비교 집계가 이 서버를 쓰는 사람 모두에게 공유됩니다. 여러 사람에게 공개하기 전에는 접근 제어와 전송 암호화, 사용자별 데이터 영역을 별도로 설계하세요. 기본 구성은 로컬 실습용입니다. Prometheus와 관리 경로를 인터넷에 공개하지 마세요.
- 데이터와 계정은 임시 파일 시스템에 저장하므로 컨테이너가 재시작되면 사라집니다. Prometheus 보존 설정은 한 시간과 48MB입니다. 아래 정리는 시작했던 셸에서 실행합니다.

```sh
docker compose -f compose.yaml -f compose.monitoring.yaml down
rm -- "$GILMOK_ADMIN_FILE"
rmdir -- "$KEY_DIR"
unset GILMOK_ADMIN_FILE KEY_DIR
```

구성 참고 자료는 [Spring Boot 지표](https://docs.spring.io/spring-boot/reference/actuator/metrics.html), [Prometheus 수집 설정](https://prometheus.io/docs/prometheus/latest/configuration/configuration/), [Grafana 프로비저닝](https://grafana.com/docs/grafana/latest/administration/provisioning/)입니다.

## Kubernetes 배포 전 확인

`deployments/gilmok.yaml`에 단일 복제본 Deployment와 내부 전용 ClusterIP Service가 있습니다. 비루트, 서비스 계정 토큰 미탑재, 읽기 전용 루트 파일 시스템, 임시 공간, 자원 상한과 상태 점검을 지정했습니다.

- `gilmok:1.0.0`은 로컬 예시 태그입니다. 설치할 때는 대상 노드에 이미지를 미리 넣거나 관리하는 레지스트리의 이미지 다이제스트로 바꾸세요.
- 사전 점검은 권한이 있는 격리 환경에서 `kubectl -n YOUR_NAMESPACE apply --dry-run=server --validate=strict -f deployments/gilmok.yaml`로 합니다. 명세 검증은 실제 이미지 실행과 별개입니다.
- 내부망의 접근 범위와 모니터링 권한을 제한하세요. 여러 복제본을 쓸 경우 각 인스턴스가 따로 마지막 계산 결과를 갖습니다.

## 소스 검사와 패키지

```sh
mvn -f backend/pom.xml clean verify
npm ci
npm test
npx playwright install chromium
# 위에서 실행한 길목을 켜 둔 상태에서
npm run browser
python3 scripts/package.py
```

브라우저 검사는 Node.js 22와 Playwright를 사용합니다. 설치된 Chrome을 쓰려면 `PLAYWRIGHT_CHANNEL=chrome`을 설정하세요. 테스트 주소는 `GILMOK_URL=http://127.0.0.1:8827/`로 바꿀 수 있습니다. 자동 검사는 해당 서버의 마지막 실험 지표를 갱신합니다.

Python 패키징 스크립트는 표준 라이브러리로 필요한 파일만 골라 `dist/Gilmok-1.0.0.zip`을 만듭니다. 압축을 푼 폴더에서 `sha256sum -c SHA256SUMS`로 확인할 수 있습니다. 개발용 Node 패키지, 소스 테스트와 로컬 비밀번호는 포함하지 않습니다.

원저작자의 [MIT 라이선스](LICENSE)를 따릅니다. JAR에 포함된 외부 구성 요소는 각 라이선스를 따릅니다.
