'use strict';
const vscode = require('vscode');
const {createController} = require('./controller.cjs');
function activate(context) {
 const controller = createController(vscode, context);
 context.subscriptions.push(controller);
 context.subscriptions.push(vscode.window.registerTreeDataProvider('codexToPhone.home',{getTreeItem:item=>item,getChildren:()=>[]}));
 for (const action of ['configure', 'check', 'start', 'stop','setup','open','restore','shutdown','rotate']) {
  context.subscriptions.push(vscode.commands.registerCommand('codexToPhone.' + action, () => controller.run(action)));
 }
}
module.exports = {activate};
