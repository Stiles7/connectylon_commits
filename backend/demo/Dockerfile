FROM eclipse-temurin:27-jdk AS build

WORKDIR /app

COPY pom.xml mvnw ./
COPY .mvn .mvn
COPY src/main src/main

RUN sed -i 's/\r$//' mvnw .mvn/wrapper/maven-wrapper.properties \
    && chmod +x mvnw

RUN ./mvnw -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:27-jre

WORKDIR /app

COPY --from=build /app/target/demo-0.0.1-SNAPSHOT.jar app.jar

USER 10001:10001

EXPOSE 8080

ENTRYPOINT ["java", "-jar", "app.jar"]
