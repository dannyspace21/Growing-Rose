# Red Mist updater: a tiny helper that updates the app when you press "Update now" in Settings.
# It is built from two pinned, official, multi-arch images (no package downloads at build time).
FROM docker:29-cli AS docker

FROM alpine/git:v2.56.1
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
COPY --from=docker /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
COPY updater.sh /updater.sh
ENV HOME=/tmp
ENTRYPOINT ["/bin/sh", "/updater.sh"]
