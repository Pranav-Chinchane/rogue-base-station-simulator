FROM ubuntu:jammy AS builder
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get -y install make g++ libsctp-dev lksctp-tools git libssl-dev cmake
RUN git clone https://github.com/aligungr/UERANSIM && \
    cd UERANSIM && git checkout tags/v3.2.7 && make -j"$(nproc)"

FROM ubuntu:jammy
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
        libsctp-dev lksctp-tools iproute2 iptables netbase net-tools iputils-ping && \
    apt-get autoremove -y && apt-get autoclean
COPY --from=builder /UERANSIM/build /UERANSIM/build
COPY --from=builder /UERANSIM/config /UERANSIM/config
WORKDIR /UERANSIM/build
