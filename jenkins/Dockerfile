# A real Jenkins for trying the tool. Not for production.
FROM jenkins/jenkins:lts-jdk21
RUN jenkins-plugin-cli --plugins workflow-aggregator cloudbees-folder
COPY setup.groovy /usr/share/jenkins/ref/init.groovy.d/setup.groovy.override
COPY copy-output.Jenkinsfile /usr/share/jenkins/ref/copy-output.Jenkinsfile.override
ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false"
