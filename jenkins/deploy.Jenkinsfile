pipeline {
  agent any
  parameters {
    choice(name: 'TARGET', choices: ['dev', 'staging'])
    string(name: 'VERSION', defaultValue: 'latest')
  }
  stages {
    // Nháy đơn: để shell đọc biến môi trường, tránh chèn lệnh qua tham số.
    stage('Deploy') { steps { sh 'echo "Deploy giả lập $VERSION lên $TARGET"' } }
  }
}
