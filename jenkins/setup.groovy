// Runs at every start: creates the user with its API token, and the pipeline sample-folder/copy-output.
import com.cloudbees.hudson.plugins.folder.Folder
import hudson.model.*
import hudson.security.*
import jenkins.model.Jenkins
import jenkins.model.JenkinsLocationConfiguration
import jenkins.security.ApiTokenProperty
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition
import org.jenkinsci.plugins.workflow.job.WorkflowJob

def env = System.getenv()
def jenkins = Jenkins.get()

def location = JenkinsLocationConfiguration.get()
location.url = env.JENKINS_PUBLIC_URL ?: 'http://127.0.0.1:8080/'
location.save()

def realm = new HudsonPrivateSecurityRealm(false)
jenkins.securityRealm = realm
def user = realm.createAccount(env.JENKINS_USER, env.JENKINS_PASSWORD)
def tokens = user.getProperty(ApiTokenProperty)
if (!tokens) {
  tokens = new ApiTokenProperty()
  user.addProperty(tokens)
}
tokens.revokeAllTokens()
tokens.addFixedNewToken('tool', env.JENKINS_TOKEN)
user.save()

def access = new FullControlOnceLoggedInAuthorizationStrategy()
access.allowAnonymousRead = false
jenkins.authorizationStrategy = access

def folder = jenkins.getItem('sample-folder') ?: jenkins.createProject(Folder, 'sample-folder')
def job = folder.getItem('copy-output') ?: folder.createProject(WorkflowJob, 'copy-output')
job.definition = new CpsFlowDefinition(new File('/var/jenkins_home/copy-output.Jenkinsfile').text, true)
// Jenkins only learns the parameters of a Jenkinsfile from its first build, so define them here too.
job.removeProperty(ParametersDefinitionProperty)
job.addProperty(new ParametersDefinitionProperty(
  new StringParameterDefinition('SOURCE_URL', '', 'Output link'),
  new StringParameterDefinition('DEST_PATH', '', 'Destination path')))
job.save()
jenkins.save()
